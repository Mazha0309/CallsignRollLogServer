import {
  ArrowLeftOutlined,
  BarChartOutlined,
  DeleteOutlined,
  EditOutlined,
  PlusOutlined,
  ReloadOutlined,
  SaveOutlined,
  SearchOutlined,
  StopOutlined,
  UndoOutlined,
} from '@ant-design/icons';
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Descriptions,
  Drawer,
  Form,
  Input,
  Modal,
  Segmented,
  Select,
  Space,
  Statistic,
  Tabs,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { adminApi, type AdminMember, type AdminSessionDetails, type LogPatch } from '../../api';
import { AdminReauthModal, type AdminReauthInput } from '../../components/AdminReauthModal';
import { AsyncContent } from '../../components/AsyncContent';
import { ResponsiveTable } from '../../components/ResponsiveTable';
import { ExcelCorrectionActions } from '../../components/ExcelCorrectionActions';
import { PageHeader } from '../../components/PageHeader';
import { ExcelExportActions } from '../../components/ExcelExportActions';
import { SessionRoleTag, SessionStatusTag } from '../../components/SessionBadges';
import { useAsync } from '../../hooks/useAsync';
import { useI18n } from '../../useI18n';
import {
  adminDangerActionRecovery,
  adminActionErrorMessage,
  shouldReloadAfterAdminActionError,
} from '../../utils/adminActionError';
import type { Invite, LogRecord, PublicShare } from '../../types';

type DangerAction = {
  title: string;
  run: (reason: string) => Promise<unknown>;
  onConflict?: () => void;
};

function AdminLogs({ session, accessId, danger }: { session: AdminSessionDetails['session']; accessId: string; danger: (action: DangerAction) => void }) {
  const sessionId = session.sessionId;
  const sessionDeleted = Boolean(session.deletedAt);
  const { t, locale } = useI18n();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<'timeAsc' | 'timeDesc'>('timeDesc');
  const [includeDeleted, setIncludeDeleted] = useState(false);
  const [editing, setEditing] = useState<LogRecord | null>(null);
  const [creating, setCreating] = useState(false);
  const [form] = Form.useForm<LogPatch>();
  const [messageApi, contextHolder] = message.useMessage();
  const state = useAsync(() => adminApi.sessionLogs(sessionId, accessId, { page, pageSize, q: query || undefined, includeDeleted, sort }), [sessionId, accessId, page, pageSize, query, includeDeleted, sort]);
  useEffect(() => { if (editing) form.setFieldsValue(editing); }, [editing, form]);
  useEffect(() => {
    if (sessionDeleted) {
      setEditing(null);
      setCreating(false);
    }
  }, [sessionDeleted]);
  const save = async () => {
    if (sessionDeleted || (!editing && !creating)) return;
    const value = await form.validateFields();
    const optional = (text: string | null | undefined) => text?.trim() ? text.trim() : null;
    const patch: LogPatch = {
      time: value.time, callsign: value.callsign.trim().toUpperCase(), controller: value.controller.trim().toUpperCase(),
      rstSent: optional(value.rstSent), rstRcvd: optional(value.rstRcvd), qth: optional(value.qth),
      device: optional(value.device), power: optional(value.power), antenna: optional(value.antenna),
      height: optional(value.height), remarks: optional(value.remarks),
    };
    if (creating) {
      danger({ title: t('common.create'), onConflict: state.reload, run: async (reason) => { await adminApi.createLog(sessionId, patch, reason); setCreating(false); state.reload(); } });
      return;
    }
    await adminApi.updateLog(sessionId, editing!, patch);
    messageApi.success(t('logs.saved')); setEditing(null); state.reload();
  };
  const rowActions = (row: LogRecord) => sessionDeleted ? <Typography.Text type="secondary">—</Typography.Text> : row.deletedAt
    ? <Button type="link" icon={<UndoOutlined />} onClick={() => danger({ title: t('common.restore'), onConflict: state.reload, run: async (reason) => { await adminApi.restoreLog(sessionId, row, reason); state.reload(); } })}>{t('common.restore')}</Button>
    : <Space size={0}><Button type="link" icon={<EditOutlined />} onClick={() => { setCreating(false); setEditing(row); }}>{t('common.edit')}</Button><Button danger type="link" icon={<DeleteOutlined />} onClick={() => danger({ title: t('common.delete'), onConflict: state.reload, run: async (reason) => { await adminApi.deleteLog(sessionId, row, reason); state.reload(); } })}>{t('common.delete')}</Button></Space>;
  const columns = [
    { title: t('common.time'), dataIndex: 'time', width: 170, render: (value: string) => new Date(value).toLocaleString(locale) },
    { title: t('logs.callsign'), dataIndex: 'callsign', width: 110, render: (value: string, row: LogRecord) => <Space size={4} wrap><strong>{value}</strong>{row.deletedAt && <Tag color="red">{t('session.deleted')}</Tag>}</Space> },
    { title: t('logs.controller'), dataIndex: 'controller', width: 100 },
    { title: t('logs.rstCombined'), key: 'rst', width: 120, render: (_: unknown, row: LogRecord) => `${row.rstSent ?? '—'} / ${row.rstRcvd ?? '—'}` },
    { title: t('logs.qth'), dataIndex: 'qth', ellipsis: true, render: (value: string | null) => value ?? '—' },
    { title: t('logs.device'), dataIndex: 'device', ellipsis: true, render: (value: string | null) => value ?? '—' },
    { title: t('logs.remarks'), dataIndex: 'remarks', ellipsis: true, render: (value: string | null) => value ?? '—' },
    { title: t('common.actions'), key: 'actions', width: 160, render: (_: unknown, row: LogRecord) => rowActions(row) },
  ];
  return <>{contextHolder}{sessionDeleted && <Alert showIcon type="info" message={t('admin.deletedSessionReadonly')} style={{ marginBottom: 16 }} />}
    <Card
      className="surface table-card workspace-card"
      title={<div><div className="workspace-card-title">{t('sessions.logs')}</div><div className="workspace-card-subtitle">{t('admin.logsSubtitle')}</div></div>}
      extra={<Button icon={<ReloadOutlined />} onClick={state.reload}>{t('common.refresh')}</Button>}
    >
      <div className="workspace-toolbar">
        <Input.Search className="table-toolbar-search" allowClear prefix={<SearchOutlined />} placeholder={t('common.search')} onSearch={(value) => { setPage(1); setQuery(value.trim()); }} />
        <Checkbox checked={includeDeleted} onChange={(event) => { setPage(1); setIncludeDeleted(event.target.checked); }}>{t('logs.includeDeleted')}</Checkbox>
        <Segmented
          size="small"
          value={sort}
          onChange={(value) => { setPage(1); setSort(value as 'timeAsc' | 'timeDesc'); }}
          options={[
            { value: 'timeDesc', label: t('logs.newestFirst') },
            { value: 'timeAsc', label: t('logs.oldestFirst') },
          ]}
        />
        {!sessionDeleted && <Button type="primary" icon={<PlusOutlined />} onClick={() => { setEditing(null); setCreating(true); form.resetFields(); form.setFieldsValue({ time: new Date().toISOString(), controller: '', callsign: '', rstSent: null, rstRcvd: null, qth: null, device: null, power: null, antenna: null, height: null, remarks: null }); }}>{t('common.create')}</Button>}
        <div className="workspace-toolbar-spacer" />
        <ExcelCorrectionActions administrator session={{ sessionId, status: session.status, role: 'owner', deletedAt: session.deletedAt }} onApplied={state.reload} />
      </div>
      <AsyncContent loading={state.loading} error={state.error} empty={!state.loading && !state.data?.items.length} emptyDescription={query ? t('logs.searchEmpty') : t('logs.empty')} onRetry={state.reload}>
        <ResponsiveTable<LogRecord>
          rowKey="syncId"
          dataSource={state.data?.items ?? []}
          columns={columns}
          size="middle"
          scroll={{ x: 900 }}
          mobileCard={(row) => {
            const equipment = [row.device, row.power, row.antenna, row.height].filter(Boolean).join(' · ');
            return <Card size="small" className="mobile-record-card"><Space orientation="vertical" size={8} style={{ width: '100%' }}>
              <Space wrap><strong>{row.callsign}</strong><Typography.Text type="secondary">{new Date(row.time).toLocaleString(locale)}</Typography.Text>{row.deletedAt && <Tag color="red">{t('session.deleted')}</Tag>}</Space>
              <div className="mobile-record-meta">{row.controller} · RST {row.rstSent ?? '—'} / {row.rstRcvd ?? '—'}</div>
              {(row.qth || equipment || row.remarks) && <div className="mobile-record-fields">
                {row.qth && <div className="mobile-record-field"><span className="mobile-record-label">{t('logs.qth')}</span><span className="mobile-record-value">{row.qth}</span></div>}
                {equipment && <div className="mobile-record-field"><span className="mobile-record-label">{t('logs.device')}</span><span className="mobile-record-value">{equipment}</span></div>}
                {row.remarks && <div className="mobile-record-field"><span className="mobile-record-label">{t('logs.remarks')}</span><span className="mobile-record-value">{row.remarks}</span></div>}
              </div>}
              <div className="mobile-record-actions">{rowActions(row)}</div>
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
          pagination={{ current: page, pageSize, total: state.data?.total, showSizeChanger: true, showTotal: (total) => t('sessions.logCount', { count: total }), onChange: (next, size) => { setPage(next); setPageSize(size); } }}
        />
      </AsyncContent>
    </Card>
    <Drawer width={520} title={creating ? t('common.create') : t('logs.editTitle')} open={Boolean(editing) || creating} onClose={() => { setEditing(null); setCreating(false); }} extra={<Space><Button onClick={() => { setEditing(null); setCreating(false); }}>{t('common.cancel')}</Button><Button type="primary" icon={<SaveOutlined />} onClick={() => void save()}>{t('common.save')}</Button></Space>}>
      <Form form={form} layout="vertical" requiredMark={false}><Form.Item name="time" label={t('common.time')} rules={[{ required: true }]}><Input /></Form.Item><div className="content-grid"><Form.Item name="callsign" label={t('logs.callsign')} rules={[{ required: true }]}><Input /></Form.Item><Form.Item name="controller" label={t('logs.controller')} rules={[{ required: true }]}><Input /></Form.Item></div><div className="content-grid"><Form.Item name="rstSent" label={t('logs.rstSent')}><Input /></Form.Item><Form.Item name="rstRcvd" label={t('logs.rstRcvd')}><Input /></Form.Item></div><Form.Item name="qth" label={t('logs.qth')}><Input /></Form.Item><div className="content-grid"><Form.Item name="device" label={t('logs.device')}><Input /></Form.Item><Form.Item name="power" label={t('logs.power')}><Input /></Form.Item></div><div className="content-grid"><Form.Item name="antenna" label={t('logs.antenna')}><Input /></Form.Item><Form.Item name="height" label={t('logs.height')}><Input /></Form.Item></div><Form.Item name="remarks" label={t('logs.remarks')}><Input.TextArea rows={5} /></Form.Item></Form>
    </Drawer></>;
}

function AdminMembers({ sessionId, accessId, sessionDeleted, onChanged, danger }: { sessionId: string; accessId: string; sessionDeleted: boolean; onChanged: () => void; danger: (action: DangerAction) => void }) {
  const { t, locale } = useI18n();
  const state = useAsync(() => adminApi.sessionMembers(sessionId, accessId), [sessionId, accessId]);
  const [addOpen, setAddOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [addForm] = Form.useForm<{ userId: string; role: 'editor' | 'viewer' }>();
  const [transferForm] = Form.useForm<{ targetUserId: string }>();
  const transferTargets = (state.data?.items ?? []).filter((member) => member.role !== 'owner' && !member.removedAt && !member.accountDisabledAt && !member.accountDeletedAt);
  const stageAdd = async () => {
    if (sessionDeleted) return;
    const values = await addForm.validateFields();
    setAddOpen(false);
    danger({ title: t('admin.addMember'), onConflict: state.reload, run: async (reason) => { await adminApi.addAdminMember(sessionId, values.userId.trim(), values.role, reason); addForm.resetFields(); state.reload(); onChanged(); } });
  };
  const stageTransfer = async () => {
    if (sessionDeleted) return;
    const values = await transferForm.validateFields();
    setTransferOpen(false);
    danger({ title: t('admin.transferOwnership'), onConflict: state.reload, run: async (reason) => { await adminApi.transferOwnership(sessionId, values.targetUserId, reason); transferForm.resetFields(); state.reload(); onChanged(); } });
  };
  return <>{sessionDeleted && <Alert showIcon type="info" message={t('admin.deletedMembersReadonly')} style={{ marginBottom: 16 }} />}<Card className="surface table-card workspace-card" title={<div><div className="workspace-card-title">{t('sessions.members')}</div><div className="workspace-card-subtitle">{t('admin.membersSubtitle')}</div></div>} extra={!sessionDeleted && <Space wrap><Button type="primary" icon={<PlusOutlined />} onClick={() => setAddOpen(true)}>{t('admin.addMember')}</Button><Button disabled={!transferTargets.length} onClick={() => setTransferOpen(true)}>{t('admin.transferOwnership')}</Button></Space>}><AsyncContent loading={state.loading} error={state.error} empty={!state.loading && !state.data?.items.length} emptyDescription={t('members.emptyHint')} onRetry={state.reload}>
    <ResponsiveTable<AdminMember> rowKey="membershipId" dataSource={state.data?.items ?? []} pagination={false} scroll={{ x: 800 }} columns={[
      { title: t('members.user'), dataIndex: 'username', render: (value: string, row) => <div><strong>{value}</strong><br /><span className="error-code">{row.userId}</span></div> },
      { title: t('common.role'), dataIndex: 'role', width: 170, render: (value: AdminMember['role'], row) => value === 'owner' ? <SessionRoleTag role="owner" /> : <Select disabled={sessionDeleted || Boolean(row.removedAt)} value={value} style={{ width: 130 }} options={[{ value: 'editor', label: t('role.editor') }, { value: 'viewer', label: t('role.viewer') }]} onChange={(role) => danger({ title: t('admin.changeRole'), onConflict: state.reload, run: async (reason) => { await adminApi.updateAdminMember(sessionId, row, role, reason); state.reload(); onChanged(); } })} /> },
      { title: t('members.joinedAt'), dataIndex: 'joinedAt', width: 190, render: (value: string) => new Date(value).toLocaleString(locale) },
      { title: t('common.status'), width: 130, render: (_, row) => row.removedAt ? <Tag color="red">{t('common.close')}</Tag> : <Tag color="green">{t('common.active')}</Tag> },
      { title: t('common.actions'), width: 120, render: (_, row) => sessionDeleted || row.role === 'owner' || row.removedAt ? null : <Button danger type="link" icon={<DeleteOutlined />} onClick={() => danger({ title: t('common.delete'), onConflict: state.reload, run: async (reason) => { await adminApi.removeAdminMember(sessionId, row, reason); state.reload(); onChanged(); } })}>{t('common.delete')}</Button> },
    ]} />
  </AsyncContent></Card>
  <Modal open={addOpen} title={t('admin.addMember')} okText={t('common.save')} cancelText={t('common.cancel')} onOk={() => void stageAdd()} onCancel={() => setAddOpen(false)} destroyOnHidden><Form form={addForm} layout="vertical" initialValues={{ role: 'editor' }}><Form.Item name="userId" label={t('admin.userId')} rules={[{ required: true }]}><Input /></Form.Item><Form.Item name="role" label={t('common.role')} rules={[{ required: true }]}><Select options={[{ value: 'editor', label: t('role.editor') }, { value: 'viewer', label: t('role.viewer') }]} /></Form.Item></Form></Modal>
  <Modal open={transferOpen} title={t('admin.transferOwnership')} okText={t('common.save')} cancelText={t('common.cancel')} onOk={() => void stageTransfer()} onCancel={() => setTransferOpen(false)} destroyOnHidden><Alert showIcon type="warning" message={t('admin.transferOwnershipHint')} style={{ marginBottom: 16 }} /><Form form={transferForm} layout="vertical"><Form.Item name="targetUserId" label={t('members.user')} rules={[{ required: true }]}><Select showSearch optionFilterProp="label" options={transferTargets.map((member) => ({ value: member.userId, label: `${member.username} (${member.userId})` }))} /></Form.Item></Form></Modal></>;
}

function AdminLinks({ sessionId, accessId, danger }: { sessionId: string; accessId: string; danger: (action: DangerAction) => void }) {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const invites = useAsync(() => adminApi.adminInvites(sessionId, accessId), [sessionId, accessId]);
  const shares = useAsync(() => adminApi.adminShares(sessionId, accessId), [sessionId, accessId]);
  return <Space orientation="vertical" size="large" style={{ width: '100%' }}>
    <Card className="surface table-card workspace-card" title={<div><div className="workspace-card-title">{t('sessions.invites')}</div><div className="workspace-card-subtitle">{t('invites.subtitle')}</div></div>} extra={<Button icon={<ReloadOutlined />} onClick={invites.reload}>{t('common.refresh')}</Button>}>
      <AsyncContent loading={invites.loading} error={invites.error} empty={!invites.loading && !invites.data?.items.length} emptyDescription={t('invites.emptyHint')} onRetry={invites.reload}>
        <ResponsiveTable<Invite> rowKey="inviteId" dataSource={invites.data?.items ?? []} pagination={false} size="small" scroll={{ x: 720 }} columns={[
          { title: t('invites.codeHint'), dataIndex: 'codeHint' },
          { title: t('common.role'), dataIndex: 'role' },
          { title: t('invites.expires'), dataIndex: 'expiresAt', render: (value: string) => new Date(value).toLocaleString(locale) },
          { title: t('common.actions'), key: 'actions', render: (_, row) => row.revokedAt ? null : <Button danger type="link" onClick={() => danger({ title: t('common.revoke'), onConflict: invites.reload, run: async (reason) => { await adminApi.revokeAdminInvite(sessionId, row.inviteId, reason); invites.reload(); } })}>{t('common.revoke')}</Button> },
        ]} />
      </AsyncContent>
    </Card>
    <Card className="surface table-card workspace-card" title={<div><div className="workspace-card-title">{t('sessions.shares')}</div><div className="workspace-card-subtitle">{t('shares.subtitle')}</div></div>} extra={<Button icon={<ReloadOutlined />} onClick={shares.reload}>{t('common.refresh')}</Button>}>
      <AsyncContent loading={shares.loading} error={shares.error} empty={!shares.loading && !shares.data?.items.length} emptyDescription={t('shares.emptyHint')} onRetry={shares.reload}>
        <ResponsiveTable<PublicShare> rowKey="publicShareId" dataSource={shares.data?.items ?? []} pagination={false} size="small" scroll={{ x: 760 }} columns={[
          { title: 'ID', dataIndex: 'publicShareId', ellipsis: true },
          { title: t('invites.expires'), dataIndex: 'expiresAt', width: 190, render: (value: string) => new Date(value).toLocaleString(locale) },
          { title: t('common.actions'), key: 'actions', width: 190, render: (_, row) => <Space size={0}>
            <Button type="link" icon={<BarChartOutlined />} onClick={() => navigate(`/admin/operations/liveshares/${encodeURIComponent(row.publicShareId)}`)}>{t('common.details')}</Button>
            {!row.revokedAt && <Button danger type="link" onClick={() => danger({ title: t('common.revoke'), onConflict: shares.reload, run: async (reason) => { await adminApi.revokeAdminShare(sessionId, row.publicShareId, reason); shares.reload(); } })}>{t('common.revoke')}</Button>}
          </Space> },
        ]} />
      </AsyncContent>
    </Card>
  </Space>;
}

function Governance({ details, reload, danger }: { details: AdminSessionDetails; reload: () => void; danger: (action: DangerAction) => void }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [messageApi, contextHolder] = message.useMessage();
  const [recoverOpen, setRecoverOpen] = useState(false);
  const [commandWorking, setCommandWorking] = useState<'close' | 'reopen' | null>(null);
  const [recoverForm] = Form.useForm<{ title: string; ownerUserId: string }>();
  const session = details.session;
  const liveDraftBlocksClose = details.liveDraft.hasActualContent ||
    details.liveDraft.activeLockCount > 0;
  const runCommand = async (command: 'close' | 'reopen') => {
    if (commandWorking) return;
    setCommandWorking(command);
    try {
      await adminApi.sessionCommand(session.sessionId, command, session.version);
      messageApi.success(t('settings.applied'));
      reload();
    } catch (error) {
      messageApi.error(adminActionErrorMessage(error, t('error.default')));
      if (shouldReloadAfterAdminActionError(error)) reload();
    } finally {
      setCommandWorking(null);
    }
  };
  const stageRecovery = async () => {
    const values = await recoverForm.validateFields();
    setRecoverOpen(false);
    danger({ title: t('admin.recoverSession'), onConflict: reload, run: async (reason) => {
      const recovered = await adminApi.recoverSession(session.sessionId, {
        title: values.title.trim(),
        ownerUserId: values.ownerUserId.trim(),
        reason,
      });
      recoverForm.resetFields();
      navigate(`/admin/sessions/${encodeURIComponent(recovered.recoveredSessionId)}`);
    } });
  };
  return <>{contextHolder}<div className="content-grid">
    <Card className="surface" title={t('sessions.settings')}><Form layout="vertical" initialValues={{ title: session.title }} onFinish={async ({ title }: { title: string }) => { await adminApi.updateSession(session.sessionId, session.version, title.trim()); messageApi.success(t('settings.applied')); reload(); }}><Form.Item name="title" label={t('settings.sessionTitle')} rules={[{ required: true }, { max: 200 }]}><Input disabled={Boolean(session.deletedAt)} /></Form.Item>{!session.deletedAt && <Button type="primary" htmlType="submit" icon={<SaveOutlined />}>{t('common.save')}</Button>}</Form></Card>
    <Card className="surface" title={t('common.actions')}><Alert showIcon type="warning" message={t('admin.dangerActionsHint')} style={{ marginBottom: 16 }} />
      {!session.deletedAt && session.status === 'active' && liveDraftBlocksClose && <Alert showIcon type="error" message={t('admin.forceCloseSessionHint')} style={{ marginBottom: 16 }} />}
      <Space wrap>
      {!session.deletedAt && session.status === 'active' && <Button loading={commandWorking === 'close'} disabled={commandWorking !== null} icon={<StopOutlined />} onClick={() => void runCommand('close')}>{t('admin.closeSession')}</Button>}
      {!session.deletedAt && session.status === 'active' && liveDraftBlocksClose && <Button danger icon={<StopOutlined />} onClick={() => danger({ title: t('admin.forceCloseSession'), onConflict: reload, run: async (reason) => { await adminApi.closeDiscardingLiveDraft(session.sessionId, session.version, reason); reload(); } })}>{t('admin.forceCloseSession')}</Button>}
      {!session.deletedAt && session.status === 'closed' && <Button loading={commandWorking === 'reopen'} disabled={commandWorking !== null} onClick={() => void runCommand('reopen')}>{t('admin.reopenSession')}</Button>}
      {!session.deletedAt && session.status === 'active' && <Tooltip title={t('admin.deleteRequiresClosed')}><span><Button disabled danger icon={<DeleteOutlined />}>{t('common.delete')}</Button></span></Tooltip>}
      {!session.deletedAt && session.status !== 'active' && <Button danger icon={<DeleteOutlined />} onClick={() => danger({ title: t('common.delete'), onConflict: reload, run: async (reason) => { await adminApi.deleteSession(session.sessionId, session.version, reason); reload(); } })}>{t('common.delete')}</Button>}
      {session.deletedAt && <Button type="primary" icon={<UndoOutlined />} onClick={() => { recoverForm.setFieldsValue({ title: `${session.title}${t('admin.recoveredTitleSuffix')}`, ownerUserId: session.ownerUserId }); setRecoverOpen(true); }}>{t('admin.recoverSession')}</Button>}
      <Button onClick={() => danger({ title: t('admin.exportCsv'), run: (reason) => adminApi.exportSession(session.sessionId, 'csv', false, reason) })}>{t('admin.exportCsv')}</Button>
      <Button onClick={() => danger({ title: t('admin.exportJson'), run: (reason) => adminApi.exportSession(session.sessionId, 'json', true, reason) })}>{t('admin.exportJson')}</Button>
    </Space></Card>
  </div><Modal open={recoverOpen} title={t('admin.recoverSession')} okText={t('common.save')} cancelText={t('common.cancel')} onOk={() => void stageRecovery()} onCancel={() => setRecoverOpen(false)} destroyOnHidden><Alert showIcon type="warning" message={t('admin.recoveryOwnerHint')} style={{ marginBottom: 16 }} /><Form form={recoverForm} layout="vertical"><Form.Item name="title" label={t('settings.sessionTitle')} rules={[{ required: true }, { max: 200 }]}><Input /></Form.Item><Form.Item name="ownerUserId" label={t('admin.userId')} rules={[{ required: true }]}><Input /></Form.Item></Form></Modal></>;
}

export default function AdminSessionDetailPage() {
  const { userId, sessionId = '' } = useParams();
  // Pagination and child tabs share this ID; navigating to another resource starts a new visit.
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  const accessId = useMemo(() => crypto.randomUUID(), [sessionId]);
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const state = useAsync(() => adminApi.session(sessionId, accessId), [sessionId, accessId]);
  const [dangerAction, setDangerAction] = useState<DangerAction | null>(null);
  const [messageApi, contextHolder] = message.useMessage();
  const details = state.data;
  const session = details?.session;
  const executeDanger = async ({ reason }: AdminReauthInput) => {
    if (!dangerAction) return;
    try {
      await dangerAction.run(reason);
      messageApi.success(t('settings.applied'));
      setDangerAction(null);
    } catch (error) {
      if (adminDangerActionRecovery(error) === 'dismiss-and-reload') {
        messageApi.warning(adminActionErrorMessage(error, t('error.default')));
        setDangerAction(null);
        dangerAction.onConflict?.();
        state.reload();
        return;
      }
      throw error;
    }
  };
  const tabs = details ? [
    { key: 'overview', label: t('nav.overview'), children: <>
      <div className="stat-grid">
        <Card className="surface"><Statistic title={t('sessions.logs')} value={details.counts.logs} /></Card>
        <Card className="surface"><Statistic title={t('admin.deletedLogs')} value={details.counts.deleted_logs} /></Card>
        <Card className="surface"><Statistic title={t('sessions.members')} value={details.counts.members} /></Card>
        <Card className="surface"><Statistic title={t('admin.liveDraft')} value={details.liveDraft.activeLockCount} /></Card>
      </div>
      <Card className="surface" title={t('sessions.infoTitle')}>
        <Descriptions bordered size="small" column={{ xs: 1, sm: 2 }} items={[
          { key: 'id', label: t('sessions.idLabel'), children: <Typography.Text className="identifier-value" copyable>{details.session.sessionId}</Typography.Text> },
          { key: 'owner', label: t('admin.owner'), children: details.session.ownerUsername },
          { key: 'status', label: t('common.status'), children: <SessionStatusTag status={details.session.deletedAt ? 'deleted' : details.session.status} /> },
          { key: 'version', label: t('sessions.versionLabel'), children: details.session.version },
          { key: 'seq', label: t('sessions.syncSequence'), children: details.session.highWatermarkSeq },
          { key: 'created', label: t('sessions.createdAt'), children: new Date(details.session.createdAt).toLocaleString(locale) },
          { key: 'updated', label: t('sessions.updatedAt'), children: new Date(details.session.updatedAt).toLocaleString(locale) },
        ]} />
      </Card>
    </> },
    { key: 'logs', label: t('sessions.logs'), children: <AdminLogs session={details.session} accessId={accessId} danger={setDangerAction} /> },
    { key: 'members', label: t('sessions.members'), children: <AdminMembers sessionId={sessionId} accessId={accessId} sessionDeleted={Boolean(session?.deletedAt)} onChanged={state.reload} danger={setDangerAction} /> },
    { key: 'links', label: `${t('sessions.invites')} / ${t('sessions.shares')}`, children: <AdminLinks sessionId={sessionId} accessId={accessId} danger={setDangerAction} /> },
    { key: 'settings', label: t('sessions.settings'), children: <Governance details={details} reload={state.reload} danger={setDangerAction} /> },
  ] : [];
  return <>{contextHolder}<PageHeader title={session ? <span className="session-title-row">{session.title}<SessionStatusTag status={session.deletedAt ? 'deleted' : session.status} /></span> : t('sessions.session')} description={session && <div className="session-meta"><Typography.Text className="identifier-value" copyable>{session.sessionId}</Typography.Text><span> · {t('admin.owner')}: {session.ownerUsername}</span></div>} actions={<Space wrap><Button icon={<ArrowLeftOutlined />} onClick={() => navigate(userId ? `/admin/sessions/accounts/${encodeURIComponent(userId)}` : '/admin/sessions')}>{userId ? t('admin.backToSessionAccounts') : t('sessions.back')}</Button>{session && <ExcelExportActions title={session.title} loadLogs={({ page, pageSize, includeDeleted }) => adminApi.sessionLogs(sessionId, accessId, { page, pageSize, includeDeleted })} formatError={(error) => adminActionErrorMessage(error, String(error))} />}</Space>} />
    <AsyncContent loading={state.loading} error={state.error} onRetry={state.reload}>{details && <Tabs className="detail-tabs" items={tabs} />}</AsyncContent>
    <AdminReauthModal
      open={Boolean(dangerAction)}
      title={dangerAction?.title ?? ''}
      okText={dangerAction?.title ?? t('common.save')}
      onCancel={() => setDangerAction(null)}
      onSubmit={executeDanger}
    />
  </>;
}
