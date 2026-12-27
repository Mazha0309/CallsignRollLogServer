import { EyeOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import { Button, Card, Input, Space, Tag, Typography } from 'antd';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { adminApi } from '../../api';
import { AsyncContent } from '../../components/AsyncContent';
import { ResponsiveTable } from '../../components/ResponsiveTable';
import { PageHeader } from '../../components/PageHeader';
import { useAsync } from '../../hooks/useAsync';
import { useI18n } from '../../useI18n';
import type { AdminSessionAccount } from '../../types';

export default function AdminSessionsPage() {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const state = useAsync(
    () => adminApi.sessionAccounts({ page, pageSize, q: query || undefined }),
    [page, pageSize, query],
  );
  const open = (row: AdminSessionAccount) => navigate(`/admin/sessions/accounts/${encodeURIComponent(row.user.id)}`);
  const accountTags = (row: AdminSessionAccount) => <Space size={4} wrap>
    <Typography.Text strong>{row.user.username}</Typography.Text>
    {row.user.deletedAt ? <Tag color="red">{t('session.deleted')}</Tag> : row.user.disabledAt ? <Tag color="orange">{t('admin.accountDisabled')}</Tag> : null}
  </Space>;
  return <>
    <PageHeader title={t('admin.sessionAccountsTitle')} description={t('admin.sessionAccountsDescription')} actions={<Button icon={<ReloadOutlined />} onClick={state.reload}>{t('common.refresh')}</Button>} />
    <Card className="surface table-card workspace-card">
      <div className="workspace-toolbar">
        <Input.Search className="table-toolbar-search" allowClear prefix={<SearchOutlined />} placeholder={t('admin.searchAccounts')} value={input} onChange={(event) => { setInput(event.target.value); if (!event.target.value) { setPage(1); setQuery(''); } }} onSearch={() => { setPage(1); setQuery(input.trim()); }} />
      </div>
      <AsyncContent loading={state.loading && !state.data} error={state.error} empty={!state.loading && !state.data?.items.length} emptyDescription={t('admin.noSessionAccounts')} onRetry={state.reload}>
        <ResponsiveTable<AdminSessionAccount>
          rowKey={(row) => row.user.id}
          dataSource={state.data?.items ?? []}
          loading={state.loading}
          scroll={{ x: 960 }}
          mobileCard={(row) => <Card size="small" className="mobile-record-card"><Space orientation="vertical" size={10} style={{ width: '100%' }}>
            <div>{accountTags(row)}<br /><span className="error-code">{row.user.id}</span></div>
            <div className="mobile-record-fields">
              <div className="mobile-record-field"><span className="mobile-record-label">{t('admin.allAccountSessions')}</span><span className="mobile-record-value">{row.totalSessionCount}</span></div>
              <div className="mobile-record-field"><span className="mobile-record-label">{t('sessionSource.collaboration')}</span><span className="mobile-record-value">{row.collaborationSessionCount}</span></div>
              <div className="mobile-record-field"><span className="mobile-record-label">{t('admin.ownedCollaborationSessions')}</span><span className="mobile-record-value">{row.ownedCollaborationSessionCount}</span></div>
              <div className="mobile-record-field"><span className="mobile-record-label">{t('sessionSource.personal')}</span><span className="mobile-record-value">{row.personalSessionCount}</span></div>
              <div className="mobile-record-field"><span className="mobile-record-label">{t('personalCloud.updatedAt')}</span><span className="mobile-record-value">{row.personalSnapshotUpdatedAt ? new Date(row.personalSnapshotUpdatedAt).toLocaleString(locale) : '—'}</span></div>
            </div>
            <Button type="primary" block icon={<EyeOutlined />} onClick={() => open(row)}>{t('admin.viewAccountSessions')}</Button>
          </Space></Card>}
          pagination={{ current: page, pageSize, total: state.data?.total, showSizeChanger: true, onChange: (next, size) => { setPage(next); setPageSize(size); } }}
          columns={[
            { title: t('auth.username'), dataIndex: ['user', 'username'], render: (_: string, row) => <div>{accountTags(row)}<br /><span className="error-code">{row.user.id}</span></div> },
            { title: t('admin.allAccountSessions'), dataIndex: 'totalSessionCount', width: 110 },
            { title: t('sessionSource.collaboration'), dataIndex: 'collaborationSessionCount', width: 110 },
            { title: t('admin.ownedCollaborationSessions'), dataIndex: 'ownedCollaborationSessionCount', width: 140 },
            { title: t('sessionSource.personal'), dataIndex: 'personalSessionCount', width: 110 },
            { title: t('personalCloud.updatedAt'), dataIndex: 'personalSnapshotUpdatedAt', width: 190, render: (value: string | null) => value ? new Date(value).toLocaleString(locale) : '—' },
            { title: t('common.actions'), key: 'actions', width: 130, render: (_, row) => <Button type="link" icon={<EyeOutlined />} onClick={() => open(row)}>{t('admin.viewAccountSessions')}</Button> },
          ]}
        />
      </AsyncContent>
    </Card>
  </>;
}
