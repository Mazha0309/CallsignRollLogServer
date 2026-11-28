import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PreferencesProvider } from '../PreferencesContext';
import { AdminReauthModal } from './AdminReauthModal';

const { api, remaining, MockApiError } = vi.hoisted(() => {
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
    api: { elevate: vi.fn() },
    remaining: vi.fn(() => 300),
  };
});

vi.mock('../api', () => ({
  adminApi: api,
  adminElevationRemainingSeconds: remaining,
}));

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.setItem('olt.web.locale', 'zh-CN');
  remaining.mockReturnValue(300);
  api.elevate.mockResolvedValue({});
});
afterEach(cleanup);

const mount = (onSubmit: (input: { password?: string; reason: string; confirmation?: string }) => Promise<void>, extra: { confirmationWord?: string } = {}) => render(
  <PreferencesProvider>
    <AdminReauthModal
      open
      title="危险操作"
      okText="保存"
      confirmationWord={extra.confirmationWord}
      onCancel={() => undefined}
      onSubmit={onSubmit}
    />
  </PreferencesProvider>,
);

it('uses the existing elevation and asks only for a reason', async () => {
  const user = userEvent.setup();
  const submit = vi.fn().mockResolvedValue(undefined);
  mount(submit);

  expect(await screen.findByText(/已验证，剩余/)).toBeTruthy();
  expect(screen.queryByLabelText(/^密码$/)).toBeNull();
  await user.type(screen.getByLabelText(/操作原因/), 'update setting');
  await user.click(screen.getByRole('button', { name: /^保\s*存$/ }));

  await waitFor(() => expect(submit).toHaveBeenCalledWith({ password: undefined, reason: 'update setting', confirmation: undefined }));
  expect(api.elevate).not.toHaveBeenCalled();
});

it('asks for the password when no elevation is left', async () => {
  const user = userEvent.setup();
  remaining.mockReturnValue(0);
  const submit = vi.fn().mockResolvedValue(undefined);
  mount(submit);

  await user.type(await screen.findByLabelText(/^密码$/), 'admin-password');
  await user.type(screen.getByLabelText(/操作原因/), 'rotate key');
  await user.click(screen.getByRole('button', { name: /^保\s*存$/ }));

  await waitFor(() => expect(api.elevate).toHaveBeenCalledWith('admin-password'));
  expect(submit).toHaveBeenCalledWith({ password: 'admin-password', reason: 'rotate key', confirmation: undefined });
});

it('keeps the dialog open and explains a rejected submission', async () => {
  const user = userEvent.setup();
  const submit = vi.fn().mockRejectedValue(new MockApiError(422, 'VALIDATION_FAILED', 'bad value'));
  mount(submit);

  await user.type(await screen.findByLabelText(/操作原因/), 'bad value');
  await user.click(screen.getByRole('button', { name: /^保\s*存$/ }));

  expect(await screen.findByText(/输入不符合要求/)).toBeTruthy();
  expect(screen.getByLabelText(/操作原因/)).toBeTruthy();
});

it('refuses to submit until the confirmation word matches', async () => {
  const user = userEvent.setup();
  const submit = vi.fn().mockResolvedValue(undefined);
  mount(submit, { confirmationWord: 'RESTORE' });

  await user.type(await screen.findByLabelText(/操作原因/), 'restore it');
  await user.click(screen.getByRole('button', { name: /^保\s*存$/ }));
  expect(submit).not.toHaveBeenCalled();

  await user.type(screen.getByPlaceholderText('RESTORE'), 'RESTORE');
  await user.click(screen.getByRole('button', { name: /^保\s*存$/ }));
  await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
});
