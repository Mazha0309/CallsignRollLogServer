import {
  GlobalOutlined,
  LogoutOutlined,
  MenuFoldOutlined,
  MenuOutlined,
  MenuUnfoldOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { Avatar, Button, Drawer, Dropdown, Layout, Menu, Space, Tooltip, type MenuProps } from 'antd';
import { useMemo, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import { FilingFooter } from './FilingFooter';
import { useUnsavedChanges } from './UnsavedChangesProvider';
import { usePreferences } from '../PreferencesContext';
import { useI18n } from '../useI18n';
import { createPortalMenuItems, findNavigationLabel, findNavigationTrail, resolveNavigationKey, type PortalNavigationLabels } from './portalNavigation';
import { PortalPageContext } from './PortalPageContext';

function PreferenceMenu() {
  const { t } = useI18n();
  const { locale, setLocale, themeMode, setThemeMode } = usePreferences();
  const items: MenuProps['items'] = [
    { type: 'group', label: t('appearance.language'), children: [
      { key: 'locale-zh', label: '简体中文', icon: locale === 'zh-CN' ? '✓' : null },
      { key: 'locale-en', label: 'English', icon: locale === 'en-US' ? '✓' : null },
    ] },
    { type: 'divider' },
    { type: 'group', label: t('appearance.theme'), children: [
      { key: 'theme-system', label: t('theme.system'), icon: themeMode === 'system' ? '✓' : null },
      { key: 'theme-light', label: t('theme.light'), icon: themeMode === 'light' ? '✓' : null },
      { key: 'theme-dark', label: t('theme.dark'), icon: themeMode === 'dark' ? '✓' : null },
    ] },
  ];
  return (
    <Dropdown menu={{ items, onClick: ({ key }) => {
      if (key === 'locale-zh') setLocale('zh-CN');
      if (key === 'locale-en') setLocale('en-US');
      if (key === 'theme-system') setThemeMode('system');
      if (key === 'theme-light') setThemeMode('light');
      if (key === 'theme-dark') setThemeMode('dark');
    } }} trigger={['click']}>
      <Button type="text" icon={<GlobalOutlined />} aria-label={t('appearance.language')} />
    </Dropdown>
  );
}

function Brand({ collapsed = false }: { collapsed?: boolean }) {
  const { t } = useI18n();
  return <div className="brand"><img className="brand-mark" src="/callsign-roll-log-logo.png" alt="Callsign Roll Log" />{!collapsed && <div className="brand-copy"><div className="brand-title">Callsign Roll Log</div><div className="brand-subtitle">{t('brand.subtitle')}</div></div>}</div>;
}

export function AppShell({ admin = false }: { admin?: boolean }) {
  const { user, logout } = useAuth();
  const { dark } = usePreferences();
  const { t } = useI18n();
  const { requestLeave } = useUnsavedChanges();
  const location = useLocation();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('olt.web.sidebar-collapsed') === 'true');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const width = collapsed ? 72 : 256;

  const labels = useMemo<PortalNavigationLabels>(() => ({
    memberWorkspace: t('nav.memberWorkspace'),
    overview: t('nav.overview'),
    sessions: t('nav.sessions'),
    collaboration: t('nav.collaboration'),
    friends: t('socialTitle'),
    publishing: t('nav.publishing'),
    personalData: t('nav.personalData'),
    personalCloud: t('nav.personalCloud'),
    account: t('nav.account'),
    admin: t('nav.admin'),
    adminWorkspace: t('nav.adminWorkspace'),
    adminOverview: t('nav.adminOverview'),
    accountManagement: t('nav.accountManagement'),
    users: t('nav.users'),
    accountSessions: t('nav.allSessions'),
    personalSnapshots: t('nav.personalSnapshots'),
    contentManagement: t('nav.contentManagement'),
    publicArchives: t('nav.publicArchives'),
    monitoring: t('nav.monitoring'),
    operations: t('nav.operations'),
    audit: t('nav.audit'),
    maintenance: t('nav.maintenance'),
    backups: t('backup.title'),
    retention: t('admin.retention'),
    settings: t('nav.settings'),
    memberPortal: t('nav.memberPortal'),
  }), [t]);
  const items = useMemo<MenuProps['items']>(() => createPortalMenuItems({ admin, isAdmin: user?.role === 'admin', labels }), [admin, labels, user?.role]);

  const selected = resolveNavigationKey(location.pathname + location.hash, items);
  const selectMenuItem: MenuProps['onClick'] = async ({ key }) => {
    if (key !== location.pathname && !(await requestLeave())) return;
    navigate(key);
    setDrawerOpen(false);
  };
  const selectedLabel = useMemo(() => {
    return findNavigationLabel(selected, items) ?? (admin ? t('nav.admin') : t('nav.memberPortal'));
  }, [items, selected, admin, t]);
  const pageContext = useMemo(() => {
    const trail = findNavigationTrail(selected, items);
    return [admin ? labels.adminWorkspace : labels.memberWorkspace, ...(trail ?? [])].join(' / ');
  }, [admin, items, labels, selected]);
  const desktopMenu = <Menu className="sidebar-menu" mode="inline" theme={dark ? 'dark' : 'light'} inlineCollapsed={collapsed} items={items} selectedKeys={selected ? [selected] : []} onClick={selectMenuItem} />;
  const mobileMenu = <Menu className="sidebar-menu" mode="inline" theme={dark ? 'dark' : 'light'} inlineCollapsed={false} items={items} selectedKeys={selected ? [selected] : []} onClick={selectMenuItem} />;
  const toggle = () => setCollapsed((value) => { localStorage.setItem('olt.web.sidebar-collapsed', String(!value)); return !value; });

  return (
    <Layout className="app-shell">
      <Layout.Sider className="app-sider" theme={dark ? 'dark' : 'light'} width={256} collapsedWidth={72} collapsed={collapsed} trigger={null}>
        <Brand collapsed={collapsed} />
        {desktopMenu}
        <div className="sidebar-footer">
          <Tooltip title={collapsed ? t('nav.expand') : t('nav.collapse')} placement="right">
            <Button block type="text" icon={collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />} onClick={toggle}>{!collapsed && t('nav.collapse')}</Button>
          </Tooltip>
        </div>
      </Layout.Sider>
      <Drawer className="mobile-nav-drawer" placement="left" width={280} open={drawerOpen} onClose={() => setDrawerOpen(false)} styles={{ body: { padding: 0, display: 'flex', flexDirection: 'column' } }}>
        <Brand />{mobileMenu}
      </Drawer>
      <Layout className="shell-main" style={{ marginInlineStart: width }}>
        <Layout.Header className="shell-header">
          <Space size={4}>
            <Button className="mobile-only" type="text" icon={<MenuOutlined />} onClick={() => setDrawerOpen(true)} />
            <span className="desktop-only" style={{ color: 'var(--app-muted)', fontSize: 13 }}>{admin ? t('nav.admin') : t('nav.memberPortal')}</span>
            <span className="mobile-only shell-mobile-title">{selectedLabel}</span>
          </Space>
          <div className="header-actions">
            <PreferenceMenu />
            <div className="user-chip">
              <Avatar size={30} icon={<UserOutlined />} />
              <div className="user-chip-copy"><div className="user-chip-name">{user?.username}</div><div className="user-chip-role">{user ? t(`role.${user.role}`) : ''}</div></div>
            </div>
            <Tooltip title={t('auth.logout')}><Button type="text" icon={<LogoutOutlined />} onClick={async () => { await logout(); navigate('/login', { replace: true }); }} /></Tooltip>
          </div>
        </Layout.Header>
        <Layout.Content className="shell-content">
          <PortalPageContext.Provider value={pageContext}><Outlet /></PortalPageContext.Provider>
        </Layout.Content>
        <footer className="portal-footer"><FilingFooter /></footer>
      </Layout>
    </Layout>
  );
}
