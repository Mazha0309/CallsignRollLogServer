import { EyeOutlined, LinkOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import { Button, Card, Checkbox, Input, Select, Space, Tabs, Typography } from 'antd';
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { accountApi } from '../../api';
import { useAuth } from '../../AuthContext';
import { AsyncContent } from '../../components/AsyncContent';
import { PageHeader } from '../../components/PageHeader';
import { ResponsiveTable } from '../../components/ResponsiveTable';
import { SessionRoleTag, SessionSourceTag, SessionStatusTag } from '../../components/SessionBadges';
import { useAsync } from '../../hooks/useAsync';
import { useI18n } from '../../useI18n';
import type { AccountSessionSummary } from '../../types';

type SessionTab = 'all' | 'collaboration' | 'personal';

function parseTab(value: string | null): SessionTab {
  return value === 'collaboration' || value === 'personal' ? value : 'all';
}

export default function SessionsPage() {
  const { user } = useAuth();
  return <SessionHistory key={user?.id} />;
}

function SessionHistory() {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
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
    if (tab === 'personal') setRole(undefined);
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
  const items = [...(catalog.data ?? [])].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const open = (row: AccountSessionSummary) => navigate(`/app/sessions/${row.source}/${encodeURIComponent(row.sessionId)}`);

  const hint = tab === 'collaboration' ? t('sessions.hintCollaboration')
    : tab === 'personal' ? t('sessions.hintPersonal')
      : t('sessions.hintAll');
  const emptyDescription = tab === 'collaboration' ? t('sessions.emptyCollaboration')
    : tab === 'personal' ? t('sessions.emptyPersonal')
      : t('sessions.emptyAll');
  const emptyAction = tab === 'personal'
    ? <Button onClick={() => navigate('/app/personal-cloud')}>{t('sessions.goPersonalCloud')}</Button>
    : <Button type="primary" onClick={() => navigate('/connect')}>{t('sessions.connectClient')}</Button>;

  const roleLabel = (row: AccountSessionSummary) =>
    row.role ? <SessionRoleTag role={row.role} /> : t('sessionSource.personalOwner');
  const hasFilters = Boolean(query || status || role || includeDeleted);
  const clearFilters = () => {
    setInput('');
    setQuery('');
    setStatus(undefined);
    setRole(undefined);
    setIncludeDeleted(false);
    setPage(1);
  };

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

  return <>
    <PageHeader
      title={t('sessions.unifiedTitle')}
      description={t('sessions.unifiedDescription')}
      actions={<Space wrap><Button type="primary" icon={<LinkOutlined />} onClick={() => navigate('/connect')}>{t('sessions.connectClient')}</Button><Button icon={<ReloadOutlined />} onClick={catalog.reload}>{t('common.refresh')}</Button></Space>}
    />
    <Card className="surface table-card session-list-card">
      <div className="session-list-tabs">
        <Tabs
          activeKey={tab}
          onChange={(key) => changeTab(key as SessionTab)}
          items={[
            { key: 'all', label: t('sessions.tabAll') },
            { key: 'collaboration', label: t('sessions.tabCollaboration') },
            { key: 'personal', label: t('sessions.tabPersonal') },
          ]}
        />
      </div>
      <Typography.Paragraph type="secondary" className="session-tab-hint">{hint}</Typography.Paragraph>
      <div className="workspace-toolbar">
      <Input.Search
        className="table-toolbar-search"
        allowClear
        prefix={<SearchOutlined />}
        placeholder={t('common.search')}
        value={input}
        onChange={(event) => {
          setInput(event.target.value);
          if (!event.target.value) setQuery('');
        }}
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
      {hasFilters && <Button type="link" onClick={clearFilters}>{t('common.resetFilters')}</Button>}
      </div>
      <AsyncContent
        loading={catalog.loading && !catalog.data}
        error={catalog.error}
        empty={!catalog.loading && items.length === 0}
        emptyDescription={emptyDescription}
        emptyAction={emptyAction}
        onRetry={catalog.reload}
      >
        <ResponsiveTable<AccountSessionSummary>
          rowKey={(row) => `${row.source}:${row.ownerUserId}:${row.sessionId}`}
          columns={columns}
          dataSource={items}
          loading={catalog.loading}
          scroll={{ x: 760 }}
          mobileCard={(row) => (
            <Card size="small" className="mobile-record-card">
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
                  {t('sessions.logCount', { count: row.logCount })}
                  {' · '}
                  {new Date(row.updatedAt).toLocaleString(locale)}
                </div>
                <Button type="primary" block icon={<EyeOutlined />} onClick={() => open(row)}>
                  {t('sessions.open')}
                </Button>
              </Space>
            </Card>
          )}
          pagination={{
            current: page,
            pageSize,
            total: items.length,
            showSizeChanger: true,
            onChange: (next, size) => { setPage(next); setPageSize(size); },
          }}
        />
      </AsyncContent>
    </Card>
  </>;
}
