import type { MenuProps } from 'antd';
import { describe, expect, it } from 'vitest';
import { createPortalMenuItems, findNavigationTrail, resolveNavigationKey } from './portalNavigation';

const labels = {
  memberWorkspace: 'Member workspace',
  overview: 'Overview',
  sessions: 'Sessions',
  collaboration: 'Collaboration',
  friends: 'Friends',
  publishing: 'Publishing',
  personalData: 'Personal data',
  personalCloud: 'Personal cloud',
  account: 'Account and devices',
  admin: 'Admin console',
  adminWorkspace: 'Administration',
  adminOverview: 'Service overview',
  accountManagement: 'Account management',
  users: 'Users',
  accountSessions: 'Account sessions',
  personalSnapshots: 'Personal cloud backups',
  contentManagement: 'Content management',
  publicArchives: 'Public archives',
  monitoring: 'Monitoring',
  operations: 'Operations',
  audit: 'Audit',
  maintenance: 'Data maintenance',
  backups: 'Backup and restore',
  retention: 'Event retention',
  settings: 'Server settings',
  memberPortal: 'Member workspace',
};

function menuKeys(items: MenuProps['items'] = []): string[] {
  return items.flatMap((item) => {
    if (!item) return [];
    if ('children' in item && Array.isArray(item.children)) return menuKeys(item.children);
    return 'key' in item && typeof item.key === 'string' ? [item.key] : [];
  });
}

describe('AppShell navigation', () => {
  it('groups member tasks and keeps admin tasks in a separate workspace', () => {
    const memberItems = createPortalMenuItems({ admin: false, isAdmin: true, labels });
    const adminItems = createPortalMenuItems({ admin: true, isAdmin: true, labels });

    expect(menuKeys(memberItems)).toEqual(expect.arrayContaining([
      '/app', '/app/sessions', '/app/friends', '/app/public-archives', '/app/personal-cloud', '/app/account', '/admin',
    ]));
    expect(menuKeys(adminItems)).toEqual(expect.arrayContaining([
      '/admin', '/admin/users', '/admin/sessions', '/admin/personal-snapshots', '/admin/public-archives',
      '/admin/audit', '/admin/operations', '/admin/backups', '/admin/operations#retention', '/admin/settings', '/app',
    ]));
    expect(memberItems?.some((item) => item && 'type' in item && item.type === 'group')).toBe(true);
    expect(menuKeys(adminItems)).not.toContain('admin-workspace');
    expect(adminItems?.filter((item) => item && 'type' in item && item.type === 'group')).toHaveLength(4);
    expect(adminItems).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: 'admin-account-management', label: 'Account management' }),
      expect.objectContaining({ key: 'admin-content-management', label: 'Content management' }),
      expect.objectContaining({ key: 'admin-monitoring', label: 'Monitoring' }),
      expect.objectContaining({ key: 'admin-maintenance', label: 'Data maintenance' }),
    ]));
  });

  it('selects the deepest matching route inside a grouped menu', () => {
    const items = createPortalMenuItems({ admin: true, isAdmin: true, labels });

    expect(resolveNavigationKey('/admin/sessions/accounts/user-1', items)).toBe('/admin/sessions');
    expect(resolveNavigationKey('/admin/operations/liveshares/share-1', items)).toBe('/admin/operations');
    expect(resolveNavigationKey('/admin/operations#retention', items)).toBe('/admin/operations#retention');
    expect(resolveNavigationKey('/admin/operations', items)).toBe('/admin/operations');
    expect(resolveNavigationKey('/admin', items)).toBe('/admin');
    expect(findNavigationTrail('/admin/sessions', items)).toEqual(['Account management', 'Account sessions']);
  });
});
