import {
  AppstoreOutlined,
  AuditOutlined,
  CloudOutlined,
  DatabaseOutlined,
  DeleteOutlined,
  GlobalOutlined,
  HomeOutlined,
  SettingOutlined,
  ShareAltOutlined,
  TeamOutlined,
  ToolOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { createElement } from 'react';
import type { MenuProps } from 'antd';

export type PortalNavigationLabels = {
  memberWorkspace: string;
  overview: string;
  sessions: string;
  collaboration: string;
  friends: string;
  publishing: string;
  personalData: string;
  personalCloud: string;
  account: string;
  admin: string;
  adminWorkspace: string;
  adminOverview: string;
  accountManagement: string;
  users: string;
  accountSessions: string;
  personalSnapshots: string;
  contentManagement: string;
  publicArchives: string;
  monitoring: string;
  operations: string;
  audit: string;
  maintenance: string;
  backups: string;
  retention: string;
  settings: string;
  memberPortal: string;
};

export function createPortalMenuItems({
  admin,
  isAdmin,
  labels,
}: {
  admin: boolean;
  isAdmin: boolean;
  labels: PortalNavigationLabels;
}): MenuProps['items'] {
  const memberItems: MenuProps['items'] = [
    { key: '/app', icon: createElement(HomeOutlined), label: labels.overview },
    { key: '/app/sessions', icon: createElement(DatabaseOutlined), label: labels.sessions },
    {
      key: 'member-collaboration',
      type: 'group',
      label: labels.collaboration,
      children: [{ key: '/app/friends', icon: createElement(ShareAltOutlined), label: labels.friends }],
    },
    {
      key: 'member-publishing',
      type: 'group',
      label: labels.publishing,
      children: [{ key: '/app/public-archives', icon: createElement(GlobalOutlined), label: labels.publicArchives }],
    },
    {
      key: 'member-personal-data',
      type: 'group',
      label: labels.personalData,
      children: [{ key: '/app/personal-cloud', icon: createElement(CloudOutlined), label: labels.personalCloud }],
    },
    { key: '/app/account', icon: createElement(UserOutlined), label: labels.account },
    ...(isAdmin ? [{ type: 'divider' as const }, { key: '/admin', icon: createElement(SettingOutlined), label: labels.admin }] : []),
  ];
  if (!admin) return memberItems;
  return [
    { key: '/admin', icon: createElement(HomeOutlined), label: labels.adminOverview },
    {
      key: 'admin-account-management',
      type: 'group',
      label: labels.accountManagement,
      children: [
        { key: '/admin/users', icon: createElement(TeamOutlined), label: labels.users },
        { key: '/admin/sessions', icon: createElement(DatabaseOutlined), label: labels.accountSessions },
        { key: '/admin/personal-snapshots', icon: createElement(CloudOutlined), label: labels.personalSnapshots },
      ],
    },
    {
      key: 'admin-content-management',
      type: 'group',
      label: labels.contentManagement,
      children: [{ key: '/admin/public-archives', icon: createElement(GlobalOutlined), label: labels.publicArchives }],
    },
    {
      key: 'admin-monitoring',
      type: 'group',
      label: labels.monitoring,
      children: [{ key: '/admin/operations', icon: createElement(ToolOutlined), label: labels.operations }],
    },
    { key: '/admin/audit', icon: createElement(AuditOutlined), label: labels.audit },
    {
      key: 'admin-maintenance',
      type: 'group',
      label: labels.maintenance,
      children: [
        { key: '/admin/backups', icon: createElement(DatabaseOutlined), label: labels.backups },
        { key: '/admin/operations#retention', icon: createElement(DeleteOutlined), label: labels.retention },
      ],
    },
    { key: '/admin/settings', icon: createElement(SettingOutlined), label: labels.settings },
    { type: 'divider' },
    { key: '/app', icon: createElement(AppstoreOutlined), label: labels.memberPortal },
  ];
}

export function resolveNavigationKey(location: string, items: MenuProps['items'] = []): string | undefined {
  const [pathname, hash = ''] = location.split('#', 2);
  const keys: string[] = [];
  const visit = (entries: MenuProps['items']) => {
    (entries ?? []).forEach((item) => {
      if (!item) return;
      if ('children' in item && Array.isArray(item.children)) visit(item.children);
      if ('key' in item && typeof item.key === 'string' && item.key.startsWith('/')) keys.push(item.key);
    });
  };
  visit(items);
  return keys
    .filter((key) => {
      const [route, anchor] = key.split('#', 2);
      const routeMatches = pathname === route || pathname.startsWith(`${route}/`);
      return routeMatches && (!anchor || hash === anchor);
    })
    .sort((left, right) => right.length - left.length)[0];
}

export function findNavigationLabel(pathname: string | undefined, items: MenuProps['items'] = []): string | undefined {
  for (const item of items ?? []) {
    if (!item) continue;
    if ('children' in item && Array.isArray(item.children)) {
      const nested = findNavigationLabel(pathname, item.children);
      if (nested) return nested;
    }
    if ('key' in item && item.key === pathname && 'label' in item && typeof item.label === 'string') return item.label;
  }
  return undefined;
}

export function findNavigationTrail(pathname: string | undefined, items: MenuProps['items'] = [], parents: string[] = []): string[] | undefined {
  for (const item of items ?? []) {
    if (!item) continue;
    const label = 'label' in item && typeof item.label === 'string' ? item.label : undefined;
    if ('children' in item && Array.isArray(item.children)) {
      const nested = findNavigationTrail(pathname, item.children, label ? [...parents, label] : parents);
      if (nested) return nested;
    }
    if ('key' in item && item.key === pathname && label) return [...parents, label];
  }
  return undefined;
}
