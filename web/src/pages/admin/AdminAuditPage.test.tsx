import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PreferencesProvider } from '../../PreferencesContext';
import AdminAuditPage from './AdminAuditPage';

const { api } = vi.hoisted(() => ({ api: { audit: vi.fn() } }));
vi.mock('../../api', () => ({ adminApi: api, ApiError: class extends Error {} }));

const event = {
  auditEventId: 'a1',
  action: 'user.password.reset',
  actorUserId: 'admin',
  targetId: 'u2',
  targetUserId: 'u2',
  sessionId: null,
  reason: 'user asked',
  before: { mustChangePassword: false },
  after: { mustChangePassword: true },
  details: null,
  requestId: 'req-1',
  mutationId: 'mut-1',
  occurredAt: '2026-11-28T10:00:00.000Z',
};

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.setItem('olt.web.locale', 'zh-CN');
  api.audit.mockResolvedValue({ items: [event], total: 1, page: 1, pageSize: 50 });
});
afterEach(cleanup);

const mount = () => render(
  <PreferencesProvider>
    <AdminAuditPage />
  </PreferencesProvider>,
);

it('shows a readable action label and the structured detail', async () => {
  const user = userEvent.setup();
  const { container } = mount();

  expect(await screen.findByText('重置密码')).toBeTruthy();
  expect(api.audit).toHaveBeenCalledWith({
    page: 1,
    pageSize: 50,
    action: undefined,
    actorUserId: undefined,
    targetId: undefined,
  });

  const expand = container.querySelector('.ant-table-row-expand-icon') as HTMLElement;
  await user.click(expand);
  expect(await screen.findByText('user asked')).toBeTruthy();
  expect(screen.getByText('请求 ID')).toBeTruthy();
  expect(screen.getByText('原始变更')).toBeTruthy();
});

it('filters by actor and target', async () => {
  const user = userEvent.setup();
  mount();

  const actor = await screen.findByPlaceholderText('按操作者筛选');
  await user.type(actor, 'admin{enter}');
  await waitFor(() => expect(api.audit).toHaveBeenLastCalledWith(expect.objectContaining({
    actorUserId: 'admin',
    targetId: undefined,
  })));

  const target = screen.getByPlaceholderText('按目标筛选');
  await user.type(target, 'u2{enter}');
  await waitFor(() => expect(api.audit).toHaveBeenLastCalledWith(expect.objectContaining({
    actorUserId: 'admin',
    targetId: 'u2',
  })));
});
