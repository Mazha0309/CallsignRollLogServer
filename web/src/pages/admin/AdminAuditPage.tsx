import { ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import { Button, Card, Collapse, Descriptions, Input, Select, Space, Tag, Typography } from 'antd';
import { useState } from 'react';
import { adminApi } from '../../api';
import { AsyncContent } from '../../components/AsyncContent';
import { ResponsiveTable } from '../../components/ResponsiveTable';
import { PageHeader } from '../../components/PageHeader';
import { useAsync } from '../../hooks/useAsync';
import type { AuditEvent } from '../../types';
import { useI18n } from '../../useI18n';
import { AUDIT_ACTION_OPTIONS, auditActionLabel } from './auditActions';

export default function AdminAuditPage() {
  const { t, locale } = useI18n();
  const [action, setAction] = useState<string>();
  const [actorInput, setActorInput] = useState('');
  const [actor, setActor] = useState('');
  const [targetInput, setTargetInput] = useState('');
  const [target, setTarget] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const state = useAsync(
    () => adminApi.audit({
      page,
      pageSize,
      action,
      actorUserId: actor || undefined,
      targetId: target || undefined,
    }),
    [page, pageSize, action, actor, target],
  );
  const hasFilters = Boolean(action || actorInput || actor || targetInput || target);
  const clearFilters = () => {
    setAction(undefined);
    setActorInput('');
    setActor('');
    setTargetInput('');
    setTarget('');
    setPage(1);
  };

  return <><PageHeader title={t('admin.audit')} description={t('admin.auditDescription')} actions={<Button icon={<ReloadOutlined />} onClick={state.reload}>{t('common.refresh')}</Button>} />
    <Card className="surface table-card" title={<Space className="table-toolbar" wrap>
      <Select
        allowClear
        showSearch
        optionFilterProp="label"
        placeholder={t('audit.allActions')}
        value={action}
        onChange={(value) => { setAction(value); setPage(1); }}
        style={{ width: 260 }}
        options={AUDIT_ACTION_OPTIONS.map((code) => {
          const key = auditActionLabel(code);
          return { value: code, label: key ? t(key) : code };
        })}
      />
      <Input.Search
        className="table-toolbar-search"
        allowClear
        prefix={<SearchOutlined />}
        placeholder={t('audit.searchActor')}
        value={actorInput}
        onChange={(event) => { setActorInput(event.target.value); if (!event.target.value) setActor(''); }}
        onSearch={() => { setActor(actorInput.trim()); setPage(1); }}
      />
      <Input.Search
        className="table-toolbar-search"
        allowClear
        prefix={<SearchOutlined />}
        placeholder={t('audit.searchTarget')}
        value={targetInput}
        onChange={(event) => { setTargetInput(event.target.value); if (!event.target.value) setTarget(''); }}
        onSearch={() => { setTarget(targetInput.trim()); setPage(1); }}
      />
      {hasFilters && <Button type="link" onClick={clearFilters}>{t('common.resetFilters')}</Button>}
    </Space>}>
      <AsyncContent loading={state.loading && !state.data} error={state.error} empty={!state.loading && !state.data?.items.length} onRetry={state.reload}>
        <ResponsiveTable<AuditEvent>
          rowKey="auditEventId"
          dataSource={state.data?.items ?? []}
          loading={state.loading}
          pagination={{ current: page, pageSize, total: state.data?.total, showSizeChanger: true, onChange: (next, size) => { setPage(next); setPageSize(size); } }}
          scroll={{ x: 1050 }}
          mobileCard={(row) => {
            const key = auditActionLabel(row.action);
            return <Card size="small" className="mobile-record-card"><Space orientation="vertical" size={8} style={{ width: '100%' }}>
              <strong>{new Date(row.occurredAt).toLocaleString(locale)}</strong>
              <Tag title={row.action}>{key ? t(key) : row.action}</Tag>
              <div className="mobile-record-field"><span className="mobile-record-label">{t('audit.actor')}</span><span className="mobile-record-value">{row.actorUserId ?? '—'}</span></div>
              <div className="mobile-record-field"><span className="mobile-record-label">{t('audit.target')}</span><span className="mobile-record-value">{row.targetId ?? row.sessionId ?? '—'}</span></div>
              {row.reason && <div className="mobile-record-field"><span className="mobile-record-label">{t('admin.reason')}</span><span className="mobile-record-value">{row.reason}</span></div>}
            </Space></Card>;
          }}
          expandable={{
            expandedRowRender: (row) => (
              <div>
                <Descriptions column={1} size="small" items={[
                  { key: 'reason', label: t('admin.reason'), children: row.reason ?? '—' },
                  {
                    key: 'request',
                    label: t('audit.requestId'),
                    children: row.requestId
                      ? <Typography.Text code copyable>{row.requestId}</Typography.Text>
                      : '—',
                  },
                  {
                    key: 'mutation',
                    label: t('audit.mutationId'),
                    children: row.mutationId
                      ? <Typography.Text code copyable>{row.mutationId}</Typography.Text>
                      : '—',
                  },
                ]} />
                {(row.before || row.after || row.details) && (
                  <Collapse
                    ghost
                    items={[{
                      key: 'raw',
                      label: t('audit.rawDetail'),
                      children: <pre className="json-preview">{JSON.stringify({ before: row.before, after: row.after, details: row.details }, null, 2)}</pre>,
                    }]}
                  />
                )}
              </div>
            ),
          }}
          columns={[
            { title: t('common.time'), dataIndex: 'occurredAt', width: 190, render: (value: string) => new Date(value).toLocaleString(locale) },
            {
              title: t('audit.action'),
              dataIndex: 'action',
              width: 260,
              render: (value: string) => {
                const key = auditActionLabel(value);
                return key
                  ? <Tag title={value}>{t(key)}</Tag>
                  : <Tag title={value}>{value}</Tag>;
              },
            },
            { title: t('audit.actor'), dataIndex: 'actorUserId', ellipsis: true },
            { title: t('audit.target'), dataIndex: 'targetId', ellipsis: true, render: (value: string | null, row) => value ?? row.sessionId ?? '—' },
          ]}
        />
      </AsyncContent>
    </Card>
  </>;
}
