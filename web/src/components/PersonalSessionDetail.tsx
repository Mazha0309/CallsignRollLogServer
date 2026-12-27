import {
  ArrowLeftOutlined,
  DownloadOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import {
  Alert,
  App,
  Button,
  Card,
  Checkbox,
  Descriptions,
  Input,
  Segmented,
  Space,
  Statistic,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { AsyncContent } from './AsyncContent';
import { ResponsiveTable } from './ResponsiveTable';
import { PageHeader } from './PageHeader';
import { SessionSourceTag, SessionStatusTag } from './SessionBadges';
import { ExcelExportActions } from './ExcelExportActions';
import { useAsync } from '../hooks/useAsync';
import type { LogRecord, Page, PersonalSessionDetails } from '../types';
import { useI18n } from '../useI18n';

interface PersonalSessionDetailProps {
  details: PersonalSessionDetails | null;
  loading: boolean;
  error: unknown;
  onReload: () => void;
  onBack: () => void;
  loadLogs: (params: {
    page: number;
    pageSize: number;
    q?: string;
    includeDeleted?: boolean;
    sort?: 'timeAsc' | 'timeDesc' | 'updatedDesc';
  }) => Promise<Page<LogRecord>>;
  onExport: () => Promise<void>;
  accountLabel?: ReactNode;
}

function timestamp(value: string | null, locale: string): string {
  if (!value) return '—';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString(locale);
}

function bytes(value: number, locale: string): string {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) {
    return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value / 1024)} KiB`;
  }
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value / (1024 * 1024))} MiB`;
}

function ReadOnlyLogs({ sessionId, loadLogs }: {
  sessionId: string;
  loadLogs: PersonalSessionDetailProps['loadLogs'];
}) {
  const { t, locale } = useI18n();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'timeAsc' | 'timeDesc'>('timeDesc');
  const [includeDeleted, setIncludeDeleted] = useState(false);
  const state = useAsync(() => loadLogs({
    page,
    pageSize,
    q: search || undefined,
    includeDeleted,
    sort,
  }), [sessionId, page, pageSize, search, includeDeleted, sort]);
  const columns = [
    { title: t('common.time'), dataIndex: 'time', width: 170, render: (value: string) => timestamp(value, locale) },
    { title: t('logs.callsign'), dataIndex: 'callsign', width: 110, render: (value: string, row: LogRecord) => <Space size={4} wrap><Typography.Text strong>{value}</Typography.Text>{row.deletedAt && <Tag color="red">{t('session.deleted')}</Tag>}</Space> },
    { title: t('logs.controller'), dataIndex: 'controller', width: 100 },
    { title: t('logs.rstCombined'), key: 'rst', width: 120, render: (_: unknown, row: LogRecord) => `${row.rstSent ?? '—'} / ${row.rstRcvd ?? '—'}` },
    { title: t('logs.qth'), dataIndex: 'qth', ellipsis: true, render: (value: string | null) => value ?? '—' },
    { title: t('logs.device'), dataIndex: 'device', ellipsis: true, render: (value: string | null) => value ?? '—' },
    { title: t('logs.remarks'), dataIndex: 'remarks', ellipsis: true, render: (value: string | null) => value ?? '—' },
  ];
  return <>
    <Card
      className="surface table-card workspace-card"
      title={<div><div className="workspace-card-title">{t('sessions.logs')}</div><div className="workspace-card-subtitle">{t('personalSession.readonlyHint')}</div></div>}
      extra={<Button icon={<ReloadOutlined />} onClick={state.reload}>{t('common.refresh')}</Button>}
    >
      <div className="workspace-toolbar">
        <Input.Search
          className="table-toolbar-search"
          allowClear
          prefix={<SearchOutlined />}
          placeholder={t('common.search')}
          onSearch={(value) => { setPage(1); setSearch(value.trim()); }}
        />
        <Checkbox checked={includeDeleted} onChange={(event) => { setPage(1); setIncludeDeleted(event.target.checked); }}>
          {t('logs.includeDeleted')}
        </Checkbox>
        <Segmented
          size="small"
          value={sort}
          onChange={(value) => { setPage(1); setSort(value as 'timeAsc' | 'timeDesc'); }}
          options={[
            { value: 'timeDesc', label: t('logs.newestFirst') },
            { value: 'timeAsc', label: t('logs.oldestFirst') },
          ]}
        />
      </div>
      <AsyncContent loading={state.loading} error={state.error} empty={!state.loading && !state.data?.items.length} emptyDescription={search ? t('logs.searchEmpty') : t('logs.empty')} onRetry={state.reload}>
        <ResponsiveTable<LogRecord>
          rowKey="syncId"
          dataSource={state.data?.items ?? []}
          columns={columns}
          scroll={{ x: 900 }}
          mobileCard={(row) => {
            const equipment = [row.device, row.power, row.antenna, row.height].filter(Boolean).join(' · ');
            return <Card size="small" className="mobile-record-card"><Space orientation="vertical" size={8} style={{ width: '100%' }}>
              <Space wrap><Typography.Text strong>{row.callsign}</Typography.Text><Typography.Text type="secondary">{timestamp(row.time, locale)}</Typography.Text>{row.deletedAt && <Tag color="red">{t('session.deleted')}</Tag>}</Space>
              <div className="mobile-record-meta">{row.controller} · RST {row.rstSent ?? '—'} / {row.rstRcvd ?? '—'}</div>
              {(row.qth || equipment || row.remarks) && <div className="mobile-record-fields">
                {row.qth && <div className="mobile-record-field"><span className="mobile-record-label">{t('logs.qth')}</span><span className="mobile-record-value">{row.qth}</span></div>}
                {equipment && <div className="mobile-record-field"><span className="mobile-record-label">{t('logs.device')}</span><span className="mobile-record-value">{equipment}</span></div>}
                {row.remarks && <div className="mobile-record-field"><span className="mobile-record-label">{t('logs.remarks')}</span><span className="mobile-record-value">{row.remarks}</span></div>}
              </div>}
            </Space></Card>;
          }}
          expandable={{
            expandedRowRender: (row) => <Descriptions column={{ xs: 1, sm: 2 }} size="small" items={[
              { key: 'rstSent', label: t('logs.rstSent'), children: row.rstSent ?? '—' },
              { key: 'rstRcvd', label: t('logs.rstRcvd'), children: row.rstRcvd ?? '—' },
              { key: 'qth', label: t('logs.qth'), children: row.qth ?? '—' },
              { key: 'device', label: t('logs.device'), children: row.device ?? '—' },
              { key: 'power', label: t('logs.power'), children: row.power ?? '—' },
              { key: 'antenna', label: t('logs.antenna'), children: row.antenna ?? '—' },
              { key: 'height', label: t('logs.height'), children: row.height ?? '—' },
              { key: 'remarks', label: t('logs.remarks'), children: row.remarks ?? '—' },
            ]} />,
          }}
          pagination={{
            current: page,
            pageSize,
            total: state.data?.total,
            showSizeChanger: true,
            showTotal: (total) => t('sessions.logCount', { count: total }),
            onChange: (next, size) => { setPage(next); setPageSize(size); },
          }}
          rowClassName={(row) => row.deletedAt ? 'ant-table-row-disabled' : ''}
        />
      </AsyncContent>
    </Card>
  </>;
}

export function PersonalSessionDetail(props: PersonalSessionDetailProps) {
  const { t, locale } = useI18n();
  const { message } = App.useApp();
  const [exporting, setExporting] = useState(false);
  const detail = props.details;
  const session = detail?.session;
  const exportSession = async () => {
    setExporting(true);
    try {
      await props.onExport();
      message.success(t('personalCloud.exportDatabaseV7Succeeded'));
    } catch (error) {
      message.error(t('personalCloud.exportDatabaseV7Failed', {
        message: error instanceof Error ? error.message : String(error),
      }));
    } finally {
      setExporting(false);
    }
  };
  const tabs = detail ? [
    {
      key: 'overview',
      label: t('nav.overview'),
      children: <>
        <Alert showIcon type="info" message={t('personalSession.readonlyTitle')} description={t('personalSession.readonlyDescription')} style={{ marginBottom: 16 }} />
        <div className="stat-grid">
          <Card className="surface"><Statistic title={t('sessions.logs')} value={detail.counts.logs} /></Card>
          <Card className="surface"><Statistic title={t('admin.deletedLogs')} value={detail.counts.deletedLogs} /></Card>
          <Card className="surface"><Statistic title={t('personalCloud.revision')} value={detail.snapshot.revision} /></Card>
          <Card className="surface"><Statistic title={t('personalCloud.size')} value={bytes(detail.snapshot.byteSize, locale)} /></Card>
        </div>
        <Card className="surface">
          <Descriptions bordered size="small" column={{ xs: 1, sm: 2 }} items={[
            ...(props.accountLabel ? [{ key: 'account', label: t('personalCloud.account'), children: props.accountLabel }] : []),
            { key: 'id', label: 'Session ID', children: session?.sessionId },
            { key: 'created', label: t('sessions.createdAt'), children: timestamp(session?.createdAt ?? null, locale) },
            { key: 'updated', label: t('sessions.updatedAt'), children: timestamp(session?.updatedAt ?? null, locale) },
            { key: 'snapshotUpdated', label: t('personalCloud.updatedAt'), children: timestamp(detail.snapshot.updatedAt, locale) },
            { key: 'checksum', label: 'SHA-256', children: <Typography.Text copyable className="personal-checksum">{detail.snapshot.checksum}</Typography.Text> },
          ]} />
        </Card>
      </>,
    },
    {
      key: 'logs',
      label: t('sessions.logs'),
      children: <ReadOnlyLogs sessionId={detail.session.sessionId} loadLogs={props.loadLogs} />,
    },
    {
      key: 'export',
      label: t('personalSession.exportTab'),
      children: <Card className="surface" style={{ maxWidth: 760 }}>
        <Typography.Paragraph>{t('personalCloud.exportDatabaseV7Hint')}</Typography.Paragraph>
        <Button type="primary" icon={<DownloadOutlined />} loading={exporting} onClick={() => void exportSession()}>
          {t('personalCloud.exportDatabaseV7')}
        </Button>
      </Card>,
    },
  ] : [];

  return <>
    <PageHeader
      title={session ? <span className="session-title-row">{session.title}<SessionSourceTag source="personal" /><SessionStatusTag status={session.status} /></span> : t('sessions.session')}
      description={session?.sessionId}
      actions={<Space wrap>
        {session && (
          <ExcelExportActions
            title={session.title}
            loadLogs={props.loadLogs}
          />
        )}
        <Button icon={<ReloadOutlined />} onClick={props.onReload}>{t('common.refresh')}</Button>
        <Button icon={<ArrowLeftOutlined />} onClick={props.onBack}>{t('sessions.back')}</Button>
      </Space>}
    />
    <AsyncContent loading={props.loading || (!detail && !props.error)} error={props.error} onRetry={props.onReload}>
      {detail && <Tabs className="detail-tabs" items={tabs} destroyOnHidden={false} />}
    </AsyncContent>
  </>;
}
