import { EyeOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import { Button, Card, Checkbox, Input, List, Select, Space, Table, Tabs, Typography } from 'antd';
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { accountApi } from '../../api';
import { useAuth } from '../../AuthContext';
import { AsyncContent } from '../../components/AsyncContent';
import { PageHeader } from '../../components/PageHeader';
import { SessionRoleTag, SessionSourceTag, SessionStatusTag } from '../../components/SessionBadges';
import { useAsync } from '../../hooks/useAsync';
import { useMobileLayout } from '../../hooks/useMobileLayout';
import { useI18n } from '../../useI18n';
import type { AccountSessionSummary } from '../../types';

type SessionTab = 'all' | 'collaboration' | 'personal' | 'shared';

function parseTab(value: string | null): SessionTab {
  return value === 'collaboration' || value === 'personal' || value === 'shared' ? value : 'all';
}

export default function SessionsPage() {
  const { user } = useAuth();
  return <SessionHistory key={user?.id} />;
}

function SessionHistory() {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const mobile = useMobileLayout();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = parseTab(searchParams.get('tab'));
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<SessionTab>(requestedTab);
  const [status, setStatus] = useState<string>();
  const [role, setRole] = useState<string>();
  const [includeDeleted, setIncludeDeleted] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  useEffect(() => {
    setTab(requestedTab);
  }, [requestedTab]);
  useEffect(() => {
    setPage(1);
    if (tab === 'personal' || tab === 'shared') setRole(undefined);
  }, [tab]);
  const changeTab = (next: SessionTab) => {
    setTab(next);
    setSearchParams((previous) => {
      const params = new URLSearchParams(previous);
      if (next === 'all') params.delete('tab');
      else params.set('tab', next);
      return params;
    }, { replace: true });
  };
  useEffect(() => setPage(1), [query, status, role, includeDeleted]);
  const catalog = useAsync(() => accountApi.allSessionCatalog({
    q: query || undefined,
    source: tab === 'collaboration' || tab === 'personal' ? tab : undefined,
    status,
    role: tab === 'all' || tab === 'collaboration' ? role : undefined,
    includeDeleted: includeDeleted || undefined,
  }), [query, tab, status, role, includeDeleted]);
  const shared = useAsync(() => accountApi.sharedSessions(), []);
  const needsShared = tab === 'all' || tab === 'shared';
  const ownedItems = catalog.data ?? [];
  const sharedItems: AccountSessionSummary[] = (shared.data?.items ?? []).map((row): AccountSessionSummary => ({
    source: 'shared',
    sessionId: row.sessionId,
    title: row.title,
    status: row.status as AccountSessionSummary['status'],
    role: row.canEditLogs ? 'editor' : 'viewer',
    ownerUserId: row.grantorUserId,
    ownerUsername: row.grantorUsername,
    logCount: row.logCount,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    closedAt: row.closedAt,
    deletedAt: row.deletedAt,
    snapshotRevision: null,
    sharedSource: row.source,
    grantId: row.grantId,
  })).filter(row => (!status || row.status === status)
    && (!query || `${row.title} ${row.ownerUsername} ${row.sessionId}`.toLowerCase().includes(query.toLowerCase()))
    && (!role || row.role === role));
  const merged = tab === 'shared' ? sharedItems : tab === 'all' ? [...ownedItems, ...sharedItems] : ownedItems;
  const items = [...new Map(merged.map(row => [
    row.source === 'shared'
      ? `${row.sharedSource}:${row.ownerUserId}:${row.sessionId}`
      : `${row.source}:${row.ownerUserId}:${row.sessionId}`,
    row,
  ])).values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const open = (row: AccountSessionSummary) => navigate(
    row.source === 'shared'
      ? `/app/sessions/shared/${row.sharedSource ?? 'collaboration'}/${encodeURIComponent(row.sessionId)}?grantId=${encodeURIComponent(row.grantId ?? '')}`
      : `/app/sessions/${row.source}/${encodeURIComponent(row.sessionId)}`,
  );

  const hint = tab === 'collaboration' ? t('sessions.hintCollaboration')
    : tab === 'personal' ? t('sessions.hintPersonal')
      : tab === 'shared' ? t('sessions.hintShared')
        : t('sessions.hintAll');
  const emptyDescription = tab === 'collaboration' ? t('sessions.emptyCollaboration')
    : tab === 'personal' ? t('sessions.emptyPersonal')
      : tab === 'shared' ? t('sessions.emptyShared')
        : t('sessions.emptyAll');
  const emptyAction = tab === 'shared'
    ? <Button onClick={() => navigate('/app/friends?tab=account')}>{t('sessions.goSharing')}</Button>
    : tab === 'personal'
      ? <Button onClick={() => navigate('/app/personal-cloud')}>{t('sessions.goPersonalCloud')}</Button>
      : <Button type="primary" onClick={() => navigate('/connect')}>{t('sessions.connectClient')}</Button>;

  const roleLabel = (row: AccountSessionSummary) =>
    row.role ? <SessionRoleTag role={row.role} /> : t('sessionSource.personalOwner');

  const columns = [
    {
      title: t('sessions.session'),
      dataIndex: 'title',
      key: 'title',
      render: (value: string, row: AccountSessionSummary) => <div>
        <Space size={4} wrap>
          <Typography.Text strong>{value}</Typography.Text>
          <SessionSourceTag source={row.source} />
        </Space>
        <div className="session-row-meta">
          {row.source === 'shared' ? `${t('sharing.grantor')}: ${row.ownerUsername} · ` : ''}
          {t('sessions.logCount', { count: row.logCount })}
        </div>
      </div>,
    },
    { title: t('common.status'), dataIndex: 'status', width: 120, render: (value: AccountSessionSummary['status']) => <SessionStatusTag status={value} /> },
    { title: t('common.role'), key: 'role', width: 130, render: (_: unknown, row: AccountSessionSummary) => roleLabel(row) },
    { title: t('sessions.updatedAt'), dataIndex: 'updatedAt', width: 190, render: (value: string) => new Date(value).toLocaleString(locale) },
    {
      title: t('common.actions'),
      key: 'actions',
      width: 130,
      render: (_: unknown, row: AccountSessionSummary) => (
        <Button type="link" icon={<EyeOutlined />} onClick={() => open(row)}>{t('sessions.open')}</Button>
      ),
    },
  ];

  const filters = (
    <Space className="table-toolbar" wrap>
      <Input.Search
        className="table-toolbar-search"
        allowClear
        prefix={<SearchOutlined />}
        placeholder={t('common.search')}
        value={input}
        onChange={(event) => setInput(event.target.value)}
        onSearch={() => setQuery(input.trim())}
      />
      <Select
        allowClear
        placeholder={t('common.status')}
        value={status}
        onChange={setStatus}
        style={{ width: 145 }}
        options={[
          { value: 'active', label: t('session.active') },
          { value: 'closed', label: t('session.closed') },
          { value: 'archived', label: t('session.archived') },
          { value: 'initializing', label: t('session.initializing') },
          { value: 'deleted', label: t('session.deleted') },
        ]}
      />
      {(tab === 'all' || tab === 'collaboration') && (
        <Select
          allowClear
          placeholder={t('common.role')}
          value={role}
          onChange={setRole}
          style={{ width: 135 }}
          options={[
            { value: 'owner', label: t('role.owner') },
            { value: 'editor', label: t('role.editor') },
            { value: 'viewer', label: t('role.viewer') },
          ]}
        />
      )}
      <Checkbox checked={includeDeleted} onChange={(event) => setIncludeDeleted(event.target.checked)}>
        {t('logs.includeDeleted')}
      </Checkbox>
    </Space>
  );

  return <>
    <PageHeader
      title={t('sessions.unifiedTitle')}
      description={t('sessions.unifiedDescription')}
      actions={<Space wrap><Button onClick={() => navigate('/app/friends?tab=account')}>{t('sharing.title')}</Button><Button icon={<ReloadOutlined />} onClick={() => { catalog.reload(); shared.reload(); }}>{t('common.refresh')}</Button></Space>}
    />
    <Card className="surface session-tabs-card" styles={{ body: { paddingBottom: 8 } }}>
      <Tabs
        activeKey={tab}
        onChange={(key) => changeTab(key as SessionTab)}
        items={[
          { key: 'all', label: t('sessions.tabAll') },
          { key: 'collaboration', label: t('sessions.tabCollaboration') },
          { key: 'personal', label: t('sessions.tabPersonal') },
          { key: 'shared', label: t('sessions.tabShared') },
        ]}
      />
      <Typography.Paragraph type="secondary" className="session-tab-hint">{hint}</Typography.Paragraph>
    </Card>
    <Card className="surface table-card" title={filters}>
      <AsyncContent
        loading={catalog.loading || (needsShared && shared.loading)}
        error={catalog.error ?? (needsShared ? shared.error : null)}
        empty={!catalog.loading && !(needsShared && shared.loading) && items.length === 0}
        emptyDescription={emptyDescription}
        emptyAction={emptyAction}
        onRetry={() => { catalog.reload(); shared.reload(); }}
      >
        {mobile ? (
          <List<AccountSessionSummary>
            className="session-mobile-list"
            dataSource={items}
            pagination={{
              current: page,
              pageSize,
              total: items.length,
              showSizeChanger: false,
              onChange: (next) => setPage(next),
            }}
            renderItem={(row) => (
              <List.Item>
                <Card className="session-mobile-card" size="small">
                  <Space orientation="vertical" size={10} style={{ width: '100%' }}>
                    <div className="session-mobile-title">
                      <Typography.Text strong>{row.title}</Typography.Text>
                      <SessionSourceTag source={row.source} />
                    </div>
                    <Space size={4} wrap>
                      <SessionStatusTag status={row.status} />
                      {roleLabel(row)}
                    </Space>
                    <div className="session-row-meta">
                      {row.source === 'shared' ? `${t('sharing.grantor')}: ${row.ownerUsername} · ` : ''}
                      {t('sessions.logCount', { count: row.logCount })}
                      {' · '}
                      {new Date(row.updatedAt).toLocaleString(locale)}
                    </div>
                    <Button type="primary" block icon={<EyeOutlined />} onClick={() => open(row)}>
                      {t('sessions.open')}
                    </Button>
                  </Space>
                </Card>
              </List.Item>
            )}
          />
        ) : (
          <Table<AccountSessionSummary>
            rowKey={(row) => `${row.source}:${row.sharedSource}:${row.ownerUserId}:${row.sessionId}`}
            columns={columns}
            dataSource={items}
            pagination={{
              current: page,
              pageSize,
              total: items.length,
              showSizeChanger: true,
              onChange: (next, size) => { setPage(next); setPageSize(size); },
            }}
            scroll={{ x: 860 }}
          />
        )}
      </AsyncContent>
    </Card>
  </>;
}
