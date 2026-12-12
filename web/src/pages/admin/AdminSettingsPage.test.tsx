import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PreferencesProvider } from '../../PreferencesContext';
import AdminSettingsPage from './AdminSettingsPage';

const { api, remaining, guard, MockApiError } = vi.hoisted(() => {
  class MockApiError extends Error {
    status: number;
    code: string;
    constructor(status: number, code: string, message: string) {
      super(message);
      this.status = status;
      this.code = code;
    }
  }
  return {
    MockApiError,
    api: {
      settings: vi.fn(),
      updateSettings: vi.fn(),
      registrationInvites: vi.fn(),
      generateRegistrationInvite: vi.fn(),
      revokeRegistrationInvite: vi.fn(),
      operationalSettings: vi.fn(),
      updateOperationalSettings: vi.fn(),
      llmCredential: vi.fn(),
      updateLlmCredential: vi.fn(),
      removeLlmCredential: vi.fn(),
      elevate: vi.fn(),
    },
    remaining: vi.fn(() => 300),
    guard: { setGuard: vi.fn(), requestLeave: vi.fn() },
  };
});

vi.mock('../../api', () => ({
  adminApi: api,
  ApiError: MockApiError,
  adminElevationRemainingSeconds: remaining,
}));
vi.mock('../../components/UnsavedChangesProvider', () => ({
  useUnsavedChanges: () => guard,
}));

const desired = {
  webClientUrl: '',
  officialSiteUrl: 'https://old.example/',
  corsOrigins: [],
  accessTokenTtlSeconds: 900,
  refreshTokenTtlSeconds: 2_592_000,
  rateLimitEnabled: true,
  port: 3000,
  trustProxy: false,
  jsonBodyLimit: '1mb',
  llmProvider: 'disabled',
  llmBaseUrl: '',
  llmModel: '',
  llmTimeoutSeconds: 90,
};

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  localStorage.setItem('olt.web.locale', 'zh-CN');
  remaining.mockReturnValue(300);
  api.settings.mockResolvedValue({
    registrationEnabled: true,
    registrationInviteRequired: false,
    registrationFixedInviteConfigured: false,
  });
  api.registrationInvites.mockResolvedValue({ items: [] });
  api.operationalSettings.mockResolvedValue({
    effective: desired,
    desired,
    overrides: { officialSiteUrl: 'https://old.example/' },
    sources: { officialSiteUrl: 'override', port: 'default', llmModel: 'environment' },
    restartRequired: false,
    restartRequiredKeys: [],
    readOnly: {
      environment: 'production',
      containerMode: false,
      databasePath: '/srv/openlogtool.db',
      secrets: {
        jwtConfigured: true,
        bootstrapConfigured: true,
        inviteHmacConfigured: true,
        publicShareHmacConfigured: true,
        llmApiKeyConfigured: true,
        llmApiKeySource: 'database',
      },
    },
  });
  api.llmCredential.mockResolvedValue({ configured: true, source: 'database', updatedAt: null });
  api.updateOperationalSettings.mockResolvedValue({ effective: desired, desired, overrides: {}, restartRequired: false, restartRequiredKeys: [] });
  api.updateSettings.mockResolvedValue({
    registrationEnabled: true,
    registrationInviteRequired: false,
    registrationFixedInviteConfigured: false,
  });
  api.removeLlmCredential.mockResolvedValue({ configured: false, source: 'none', updatedAt: null });
});

afterEach(cleanup);

const mount = () => render(
  <PreferencesProvider>
    <AdminSettingsPage />
  </PreferencesProvider>,
);

it('renders invitation and filing settings in the security tab', async () => {
  const user = userEvent.setup();
  mount();

  await user.click(await screen.findByRole('tab', { name: '安全与登录' }));
  expect(await screen.findByText('需要邀请码')).toBeTruthy();
  expect(screen.getByText('备案页脚')).toBeTruthy();
  expect(screen.getByText('尚未设置备案页脚')).toBeTruthy();
  expect(screen.getByText('生成邀请码')).toBeTruthy();
  expect(screen.getByPlaceholderText(/<a href=/)).toBeTruthy();
});

it('shows where values came from and saves only the current group', async () => {
  const user = userEvent.setup();
  mount();

  await user.click(await screen.findByRole('tab', { name: '对外连接' }));
  expect((await screen.findAllByText('后台覆盖')).length).toBeGreaterThan(0);

  const url = screen.getByLabelText(/协会官网地址/);
  await user.clear(url);
  await user.type(url, 'https://new.example.org/');
  await user.click(screen.getByRole('button', { name: /保\s*存/ }));

  expect(await screen.findByText(/已验证，剩余/)).toBeTruthy();
  await user.type(screen.getByLabelText(/操作原因/), 'update official site');
  await user.click(screen.getAllByRole('button', { name: /^保\s*存$/ }).at(-1)!);

  await waitFor(() => expect(api.updateOperationalSettings).toHaveBeenCalledWith(
    { webClientUrl: '', officialSiteUrl: 'https://new.example.org/', corsOrigins: [] },
    'update official site',
  ));
  expect(api.elevate).not.toHaveBeenCalled();
});

it('keeps the dialog open and shows the error when saving is rejected', async () => {
  const user = userEvent.setup();
  api.updateOperationalSettings.mockRejectedValue(
    new MockApiError(422, 'VALIDATION_FAILED', 'officialSiteUrl must be a URL'),
  );
  mount();

  await user.click(await screen.findByRole('tab', { name: '对外连接' }));
  await user.click(screen.getByRole('button', { name: /保\s*存/ }));
  await user.type(await screen.findByLabelText(/操作原因/), 'bad url');
  await user.click(screen.getAllByRole('button', { name: /^保\s*存$/ }).at(-1)!);

  expect(await screen.findByText(/输入不符合要求/)).toBeTruthy();
  expect(screen.getByLabelText(/操作原因/)).toBeTruthy();
});

it('asks for the password when the elevation is gone', async () => {
  const user = userEvent.setup();
  remaining.mockReturnValue(0);
  mount();

  await user.click(await screen.findByRole('tab', { name: '对外连接' }));
  await user.click(screen.getByRole('button', { name: /保\s*存/ }));
  expect(await screen.findByLabelText(/^密码$/)).toBeTruthy();
});

it('deletes a stored llm key with a reason', async () => {
  const user = userEvent.setup();
  mount();

  await user.click(await screen.findByRole('tab', { name: '服务端 LLM' }));
  await user.click(await screen.findByRole('button', { name: /删除已保存的密钥/ }));
  await user.type(await screen.findByLabelText(/操作原因/), 'rotate the key');
  await user.click(screen.getAllByRole('button', { name: /^保\s*存$/ }).at(-1)!);

  await waitFor(() => expect(api.removeLlmCredential).toHaveBeenCalledWith('rotate the key'));
});

it('registers a dirty guard that flips after an edit', async () => {
  const user = userEvent.setup();
  mount();

  await screen.findByRole('tab', { name: '对外连接' });
  const registered = guard.setGuard.mock.calls.at(-1)?.[0] as (() => boolean) | undefined;
  expect(registered).toBeTypeOf('function');
  expect(registered!()).toBe(false);

  const url = screen.getByLabelText(/协会官网地址/);
  await user.clear(url);
  await user.type(url, 'https://dirty.example/');
  expect(registered!()).toBe(true);
});
