import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useParams } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PreferencesProvider } from '../../PreferencesContext';
import PublicArchiveListsPage from './PublicArchiveListsPage';
import { archiveAliasPublicUrl, archiveListPublicUrl } from '../../utils/publicArchiveUrls';

const { archiveApi, ApiError } = vi.hoisted(() => {
  class ApiError extends Error {
    readonly status: number;
    readonly code: string;
    constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code; }
  }
  return {
    archiveApi: { list: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn(), publish: vi.fn(), unpublish: vi.fn() },
    ApiError,
  };
});

vi.mock('../../api', () => ({ archiveApi, ApiError }));

const manageable = { canManageContents: true, canManageAccounts: true };

function DetailProbe() {
  const { listId } = useParams();
  return <div>detail route {listId}</div>;
}

function renderPage() {
  return render(<PreferencesProvider><MemoryRouter initialEntries={['/app/public-archives']}><Routes>
    <Route path="/app/public-archives" element={<PublicArchiveListsPage />} />
    <Route path="/app/public-archives/:listId" element={<DetailProbe />} />
  </Routes></MemoryRouter></PreferencesProvider>);
}

describe('PublicArchiveListsPage', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    document.querySelectorAll('.ant-message').forEach((element) => element.remove());
    Object.defineProperty(window.navigator, 'clipboard', { value: { writeText: vi.fn().mockResolvedValue(undefined) }, configurable: true });
  });
  afterEach(cleanup);

  it('renders owner username, alias tag, and publish state for every list', async () => {
    archiveApi.list.mockResolvedValue({ items: [
      { id: 'list-1', title: 'Aliased net', ownerUserId: 'owner-1', ownerUsername: 'BA1ABC', isPublished: true, displayAlias: 'BR5AI', capabilities: manageable },
      { id: 'list-2', title: 'Draft net', ownerUserId: 'owner-2', ownerUsername: 'BD4XYZ', isPublished: false, capabilities: manageable },
    ], page: 1, pageSize: 25, total: 2, totalPages: 1 });

    renderPage();
    expect(screen.queryByText('From archive to public page')).toBeNull();
    expect(screen.queryByText(/Flow: create an archive/)).toBeNull();
    const aliased = (await screen.findByText('Aliased net')).closest<HTMLElement>('.archive-list-card')!;
    expect(aliased.className.includes('ant-card-bordered')).toBe(false);
    expect(within(aliased).getByText(/BA1ABC/)).not.toBeNull();
    expect(within(aliased).getByText(/BR5AI/)).not.toBeNull();
    expect(within(aliased).getByText('Published')).not.toBeNull();
    expect(within(aliased).getByRole('button', { name: /manage/i })).not.toBeNull();

    const draft = screen.getByText('Draft net').closest<HTMLElement>('.archive-list-card')!;
    expect(within(draft).getByText(/BD4XYZ/)).not.toBeNull();
    expect(within(draft).getByText('Unpublished')).not.toBeNull();
    expect(within(draft).getByRole('button', { name: /manage/i })).not.toBeNull();
    expect(within(draft).queryByRole('button', { name: /copy public link/i })).toBeNull();
  });

  it('puts archive management first and keeps published actions out of the list overview', async () => {
    archiveApi.list.mockResolvedValue({ items: [
      { id: 'list-1', title: 'Published net', ownerUserId: 'owner-1', ownerUsername: 'BA1ABC', isPublished: true, displayAlias: 'BR5AI', capabilities: manageable },
      { id: 'list-2', title: 'Draft net', ownerUserId: 'owner-1', ownerUsername: 'BA1ABC', isPublished: false, capabilities: manageable },
    ], page: 1, pageSize: 25, total: 2, totalPages: 1 });

    renderPage();
    const publishedCard = (await screen.findByText('Published net')).closest<HTMLElement>('.archive-list-card')!;
    expect(within(publishedCard).getByRole('link', { name: /open public page/i }).getAttribute('href')).toBe('/BR5AI');
    expect(within(publishedCard).getByText(`${window.location.origin}/BR5AI`)).not.toBeNull();
    expect(within(publishedCard).queryByRole('button', { name: /^publish$/i })).toBeNull();
    expect(within(publishedCard).queryByRole('button', { name: /unpublish/i })).toBeNull();
    await userEvent.setup().click(within(publishedCard).getByRole('button', { name: /manage/i }));
    await screen.findByText('detail route list-1');
  });

  it('copies the alias public address for aliased lists and the internal address otherwise', async () => {
    archiveApi.list.mockResolvedValue({ items: [
      { id: 'list-1', title: 'Aliased net', ownerUserId: 'owner-1', ownerUsername: 'BA1ABC', isPublished: true, displayAlias: 'BR5AI', capabilities: manageable },
      { id: 'list-2', title: 'Internal net', ownerUserId: 'owner-1', ownerUsername: 'BA1ABC', isPublished: true, capabilities: manageable },
    ], page: 1, pageSize: 25, total: 2, totalPages: 1 });

    renderPage();
    const user = userEvent.setup();
    const aliased = (await screen.findByText('Aliased net')).closest<HTMLElement>('.archive-list-card')!;
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(window.navigator.clipboard, 'writeText', { value: writeText, configurable: true });
    await user.click(within(aliased).getByRole('button', { name: /copy public link/i }));
    expect(writeText).toHaveBeenLastCalledWith(`${window.location.origin}/BR5AI`);

    const internal = screen.getByText('Internal net').closest<HTMLElement>('.archive-list-card')!;
    await user.click(within(internal).getByRole('button', { name: /copy public link/i }));
    expect(writeText).toHaveBeenLastCalledWith(`${window.location.origin}/live/list/list-2`);
    expect(archiveAliasPublicUrl('BR5AI')).toBe('/BR5AI');
    expect(archiveListPublicUrl('list-2')).toBe('/live/list/list-2');
  });

  it('keeps publish and unpublish actions out of the overview cards', async () => {
    archiveApi.list.mockResolvedValue({ items: [{ id: 'list-1', title: 'Draft net', ownerUserId: 'owner-1', ownerUsername: 'BA1ABC', isPublished: false, capabilities: manageable }], page: 1, pageSize: 25, total: 1, totalPages: 1 });
    renderPage();
    await screen.findByText('Draft net');
    expect(screen.queryByRole('button', { name: /^publish$/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /unpublish/i })).toBeNull();
    expect(archiveApi.publish).not.toHaveBeenCalled();
  });

  it('opens the dedicated detail route from the list title', async () => {
    archiveApi.list.mockResolvedValue({ items: [{ id: 'list-1', title: 'Aliased net', ownerUserId: 'owner-1', ownerUsername: 'BA1ABC', isPublished: true, displayAlias: 'BR5AI', capabilities: manageable }], page: 1, pageSize: 25, total: 1, totalPages: 1 });

    renderPage();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('link', { name: 'Aliased net' }));

    await screen.findByText('detail route list-1');
  });

  it('creates an archive list and reloads the table', async () => {
    archiveApi.list.mockResolvedValue({ items: [], page: 1, pageSize: 25, total: 0, totalPages: 0 });
    archiveApi.create.mockResolvedValue({ id: 'list-1', title: 'Friday Net', ownerUserId: 'owner-1', ownerUsername: 'BA1ABC', isPublished: false, capabilities: manageable });

    renderPage();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /create archive/i }));
    await user.type(screen.getByLabelText(/title/i), 'Friday Net');
    await user.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => expect(archiveApi.create).toHaveBeenCalledWith('Friday Net'));
    await waitFor(() => expect(archiveApi.list).toHaveBeenCalledTimes(2));
  });

  it('requests the selected archive-list page', async () => {
    archiveApi.list.mockResolvedValue({ items: [{ id: 'list-2', title: 'Second page list', ownerUserId: 'owner-1', ownerUsername: 'BA1ABC', isPublished: false, capabilities: manageable }], page: 1, pageSize: 25, total: 51, totalPages: 3 });

    renderPage();
    const user = userEvent.setup();
    await screen.findByText('Second page list');
    await user.click(screen.getByRole('listitem', { name: '2' }));

    expect(archiveApi.list).toHaveBeenLastCalledWith({ page: 2, pageSize: 25 });
  });

  it('returns to the previous page after deleting the sole final-page list', async () => {
    archiveApi.list.mockImplementation(({ page }: { page: number }) => Promise.resolve(
      page === 1
        ? { items: [{ id: 'list-1', title: 'First page list', ownerUserId: 'owner-1', ownerUsername: 'BA1ABC', isPublished: false, capabilities: manageable }], page: 1, pageSize: 25, total: 26, totalPages: 2 }
        : archiveApi.remove.mock.calls.length
          ? { items: [], page: 2, pageSize: 25, total: 25, totalPages: 1 }
          : { items: [{ id: 'list-26', title: 'Final page list', ownerUserId: 'owner-1', ownerUsername: 'BA1ABC', isPublished: false, capabilities: manageable }], page: 2, pageSize: 25, total: 26, totalPages: 2 },
    ));
    archiveApi.remove.mockResolvedValue({});

    renderPage();
    const user = userEvent.setup();
    await screen.findByText('First page list');
    await user.click(screen.getByRole('listitem', { name: '2' }));
    await screen.findByText('Final page list');
    const finalCard = screen.getByText('Final page list').closest<HTMLElement>('.archive-list-card')!;
    await user.click(within(finalCard).getByRole('button', { name: /actions/i }));
    await user.click(await screen.findByRole('menuitem', { name: /delete/i }));
    await user.click(await screen.findByRole('button', { name: /^delete$/i }));

    await screen.findByText('First page list');
    expect(archiveApi.remove).toHaveBeenCalledWith('list-26');
    expect(archiveApi.list).toHaveBeenLastCalledWith({ page: 1, pageSize: 25 });
  });
});
