import { ArrowLeftOutlined, EyeOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import { Button, Card, Checkbox, Input, Select, Space, Typography } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { adminApi } from '../../api';
import { AsyncContent } from '../../components/AsyncContent';
import { ResponsiveTable } from '../../components/ResponsiveTable';
import { PageHeader } from '../../components/PageHeader';
import { SessionRoleTag, SessionSourceTag, SessionStatusTag } from '../../components/SessionBadges';
import { useAsync } from '../../hooks/useAsync';
import { useI18n } from '../../useI18n';
import type { AccountSessionSummary } from '../../types';

export default function AdminAccountSessionsPage() {
  const { userId = '' } = useParams();
  // Reuse one audited visit ID while this account page remains mounted.
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  const accessId = useMemo(() => crypto.randomUUID(), [userId]);
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const [source, setSource] = useState<'collaboration' | 'personal'>();
  const [status, setStatus] = useState<string>();
  const [role, setRole] = useState<string>();
  const [includeDeleted, setIncludeDeleted] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  useEffect(() => setPage(1), [query, source, status, role, includeDeleted]);
  const state = useAsync(() => adminApi.accountSessions(userId, accessId, {
    page,
    pageSize,
    q: query || undefined,
    source,
    status,
    role: source === 'personal' ? undefined : role,
    includeDeleted: includeDeleted || undefined,
  }), [userId, accessId, page, pageSize, query, source, status, role, includeDeleted]);
  const owner = state.data?.user;
  const catalog = state.data?.catalog;
  const items = catalog?.items ?? [];
  const open = (row: AccountSessionSummary) => navigate(
    `/admin/sessions/accounts/${encodeURIComponent(userId)}/${row.source}/${encodeURIComponent(row.sessionId)}`,
  );
  const roleLabel = (row: AccountSessionSummary) => row.role ? <SessionRoleTag role={row.role} /> : t('sessionSource.personalOwner');
  const hasFilters = Boolean(input || query || source || status || role || includeDeleted);
  const clearFilters = () => {
    setInput('');
    setQuery('');
    setSource(undefined);
    setStatus(undefined);
    setRole(undefined);
    setIncludeDeleted(false);
  };
  return <>
    <PageHeader
      title={owner?.username ?? t('admin.accountSessionsTitle')}
      description={owner ? <>{t('admin.accountSessionsDescription')} · <span className="identifier-value">{owner.id}</span></> : t('admin.accountSessionsDescription')}
      back={<Button type="link" icon={<ArrowLeftOutlined />} onClick={() => navigate('/admin/sessions')}>{t('admin.backToSessionAccounts')}</Button>}
      actions={<Button icon={<ReloadOutlined />} onClick={state.reload}>{t('common.refresh')}</Button>}
    />
    <Card className="surface table-card workspace-card">
      <div className="workspace-toolbar">
        <Input.Search className="table-toolbar-search" allowClear prefix={<SearchOutlined />} placeholder={t('common.search')} value={input} onChange={(event) => { setInput(event.target.value); if (!event.target.value) setQuery(''); }} onSearch={() => setQuery(input.trim())} />
        <Select allowClear placeholder={t('sessions.type')} value={source} onChange={setSource} style={{ width: 150 }} options={[
          { value: 'collaboration', label: t('sessionSource.collaboration') },
          { value: 'personal', label: t('sessionSource.personal') },
        ]} />
        <Select allowClear placeholder={t('common.status')} value={status} onChange={setStatus} style={{ width: 145 }} options={[
          { value: 'active', label: t('session.active') },
          { value: 'closed', label: t('session.closed') },
          { value: 'archived', label: t('session.archived') },
          { value: 'initializing', label: t('session.initializing') },
          { value: 'deleted', label: t('session.deleted') },
        ]} />
        <Select disabled={source === 'personal'} allowClear placeholder={t('common.role')} value={role} onChange={setRole} style={{ width: 135 }} options={[
          { value: 'owner', label: t('role.owner') },
          { value: 'editor', label: t('role.editor') },
          { value: 'viewer', label: t('role.viewer') },
        ]} />
        <Checkbox checked={includeDeleted} onChange={(event) => setIncludeDeleted(event.target.checked)}>{t('logs.includeDeleted')}</Checkbox>
        {hasFilters && <Button type="link" onClick={clearFilters}>{t('common.resetFilters')}</Button>}
      </div>
      <AsyncContent loading={state.loading && !state.data} error={state.error} empty={!state.loading && !items.length} emptyDescription={t('admin.accountSessionsEmpty')} onRetry={state.reload}>
        <ResponsiveTable<AccountSessionSummary>
          rowKey={(row) => `${row.source}:${row.sessionId}`}
          dataSource={items}
          loading={state.loading}
          scroll={{ x: 960 }}
          mobileCard={(row) => <Card size="small" className="mobile-record-card"><Space orientation="vertical" size={10} style={{ width: '100%' }}>
            <Space size={4} wrap><Typography.Text strong>{row.title}</Typography.Text><SessionSourceTag source={row.source} /></Space>
            <Space size={4} wrap><SessionStatusTag status={row.status} />{roleLabel(row)}</Space>
            <div className="mobile-record-fields">
              <div className="mobile-record-field"><span className="mobile-record-label">{t('sessions.logs')}</span><span className="mobile-record-value">{row.logCount}</span></div>
              <div className="mobile-record-field"><span className="mobile-record-label">{t('admin.owner')}</span><span className="mobile-record-value">{row.ownerUsername}</span></div>
              <div className="mobile-record-field"><span className="mobile-record-label">{t('sessions.updatedAt')}</span><span className="mobile-record-value">{new Date(row.updatedAt).toLocaleString(locale)}</span></div>
            </div>
            <Button type="primary" block icon={<EyeOutlined />} onClick={() => open(row)}>{t('common.details')}</Button>
          </Space></Card>}
          pagination={{ current: page, pageSize, total: catalog?.total, showSizeChanger: true, onChange: (next, size) => { setPage(next); setPageSize(size); } }}
          columns={[
            { title: t('sessions.session'), dataIndex: 'title', render: (value: string, row) => <div><Space size={4} wrap><Typography.Text strong>{value}</Typography.Text><SessionSourceTag source={row.source} /></Space><br /><span className="error-code">{row.sessionId}</span></div> },
            { title: t('common.status'), dataIndex: 'status', width: 110, render: (value: AccountSessionSummary['status']) => <SessionStatusTag status={value} /> },
            { title: t('admin.accountRole'), dataIndex: 'role', width: 120, render: (_: unknown, row: AccountSessionSummary) => roleLabel(row) },
            { title: t('admin.owner'), dataIndex: 'ownerUsername', width: 140 },
            { title: t('sessions.logs'), dataIndex: 'logCount', width: 90 },
            { title: t('sessions.updatedAt'), dataIndex: 'updatedAt', width: 190, render: (value: string) => new Date(value).toLocaleString(locale) },
            { title: t('common.actions'), key: 'actions', width: 100, render: (_: unknown, row: AccountSessionSummary) => <Button type="link" icon={<EyeOutlined />} onClick={() => open(row)}>{t('common.details')}</Button> },
          ]}
        />
      </AsyncContent>
    </Card>
  </>;
}
