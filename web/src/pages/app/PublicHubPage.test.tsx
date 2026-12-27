import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PreferencesProvider } from '../../PreferencesContext';
import PublicHubPage from './PublicHubPage';

const { archiveApi, sessionsApi } = vi.hoisted(() => ({
  archiveApi: {
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    publish: vi.fn(),
    unpublish: vi.fn(),
  },
  sessionsApi: { list: vi.fn() },
}));

vi.mock('../../api', () => ({
  archiveApi,
  sessionsApi,
  ApiError: class extends Error {},
}));

function renderPage() {
  return render(<PreferencesProvider><MemoryRouter initialEntries={['/app/public-archives']}><Routes>
    <Route path="/app/public-archives" element={<PublicHubPage />} />
    <Route path="/app/sessions/collaboration/:id" element={<div>session route</div>} />
  </Routes></MemoryRouter></PreferencesProvider>);
}

describe('PublicHubPage', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.setItem('olt.web.locale', 'zh-CN');
    archiveApi.list.mockResolvedValue({ items: [], page: 1, pageSize: 25, total: 0, totalPages: 0 });
    sessionsApi.list.mockResolvedValue([{ sessionId: 's1', title: 'Evening Net', status: 'active', role: 'owner', updatedAt: '2026-12-27T00:00:00Z' }]);
  });
  afterEach(() => { cleanup(); localStorage.clear(); });

  it('keeps archive creation available on the embedded archive tab', async () => {
    renderPage();
    expect(await screen.findByRole('button', { name: /创建归档|Create archive/ })).toBeTruthy();
  });

  it('routes owned sessions from the live tab to the session live-share tab', async () => {
    renderPage();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('tab', { name: /实时分享|Live sharing/ }));
    expect(await screen.findByText('Evening Net')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /管理公开实时页/ }));
    await waitFor(() => expect(screen.getByText('session route')).toBeTruthy());
  });
});
