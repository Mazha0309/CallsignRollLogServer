import { CopyOutlined, LinkOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, Card, Input, List, Modal, Popconfirm, Select, Space, Table, Tag, Typography, message } from 'antd';
import { Link, useParams } from 'react-router-dom';
import { useState } from 'react';
import { ApiError, archiveApi } from '../../api';
import { AsyncContent } from '../../components/AsyncContent';
import { ResponsiveTable } from '../../components/ResponsiveTable';
import { PageHeader } from '../../components/PageHeader';
import { useAsync } from '../../hooks/useAsync';
import { useMobileLayout } from '../../hooks/useMobileLayout';
import type { AvailableArchiveSourceSession, PublicArchiveListUser, PublicArchiveSession } from '../../types';
import { useI18n } from '../../useI18n';
import { archiveAliasPublicUrl, archiveListPublicUrl } from '../../utils/publicArchiveUrls';

function errorMessage(error: unknown, fallback: string) {
  return error instanceof ApiError ? `${error.message} (${error.code})` : error instanceof Error ? error.message : fallback;
}

function archiveSourceSessionKey(session: Pick<AvailableArchiveSourceSession, 'source' | 'ownerUserId' | 'sessionId'>) {
  return JSON.stringify([session.source, session.ownerUserId, session.sessionId]);
}

export default function PublicArchiveListDetailPage() {
  const { listId = '' } = useParams();
  const { t, locale } = useI18n();
  const mobile = useMobileLayout();
  const [messageApi, contextHolder] = message.useMessage();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [source, setSource] = useState<'personal' | 'collaboration'>();
  const [availablePage, setAvailablePage] = useState(1);
  const [selectedSessions, setSelectedSessions] = useState<Map<string, AvailableArchiveSourceSession>>(() => new Map());
  const [addingSessions, setAddingSessions] = useState(false);
  const [candidateKind, setCandidateKind] = useState<'members' | 'sources'>('members');
  const [candidateQuery, setCandidateQuery] = useState('');
  const [candidateId, setCandidateId] = useState<{ members?: string; sources?: string }>({});
  const [username, setUsername] = useState({ members: '', sources: '' });
  const [publishing, setPublishing] = useState(false);
  const detail = useAsync(() => archiveApi.detail(listId), [listId]);
  const available = useAsync(() => pickerOpen ? archiveApi.availableSessions(listId, { page: availablePage, pageSize: 25, source }) : Promise.resolve({ items: [], page: 1, pageSize: 25, total: 0, totalPages: 0 }), [listId, pickerOpen, availablePage, source]);
  const canManageAccounts = Boolean(detail.data?.capabilities.canManageAccounts);
  const members = useAsync(() => canManageAccounts ? archiveApi.members(listId) : Promise.resolve([]), [listId, canManageAccounts]);
  const sources = useAsync(() => canManageAccounts ? archiveApi.sources(listId) : Promise.resolve([]), [listId, canManageAccounts]);
  const candidates = useAsync(() => canManageAccounts ? archiveApi.candidateAccounts(listId, { kind: candidateKind, page: 1, pageSize: 25, q: candidateQuery }) : Promise.resolve({ items: [], page: 1, pageSize: 25, total: 0, totalPages: 0 }), [listId, canManageAccounts, candidateKind, candidateQuery]);
  const reload = () => detail.reload();
  const mutate = async (action: () => Promise<unknown>) => { try { await action(); reload(); members.reload(); sources.reload(); } catch (error) { messageApi.error(errorMessage(error, t('error.default'))); } };
  const copy = async (path: string) => { try { await window.navigator.clipboard.writeText(`${window.location.origin}${path}`); messageApi.success(t('common.copied')); } catch { messageApi.error(t('error.default')); } };
  const togglePublished = async (published: boolean) => {
    setPublishing(true);
    try {
      if (published) await archiveApi.unpublish(listId);
      else await archiveApi.publish(listId);
      reload();
    } catch (error) {
      messageApi.error(error instanceof ApiError && error.code === 'ARCHIVE_LIST_EMPTY'
        ? t('archives.emptyPublishError')
        : errorMessage(error, t('error.default')));
    } finally {
      setPublishing(false);
    }
  };
  const addSelectedSessions = async () => {
    const sessions = [...selectedSessions.values()];
    if (!sessions.length) return;
    setAddingSessions(true);
    try {
      await archiveApi.addSessions(listId, sessions.map((session) => ({
        sourceUserId: session.ownerUserId,
        sourceKind: session.source,
        sourceSessionId: session.sessionId,
      })));
      setSelectedSessions(new Map());
      setPickerOpen(false);
      reload();
      messageApi.success(t('archives.addedSessions', { count: sessions.length }));
    } catch (error) {
      messageApi.error(errorMessage(error, t('error.default')));
    } finally {
      setAddingSessions(false);
    }
  };

  return <>{contextHolder}
    <PageHeader title={detail.data?.title ?? t('archives.detailTitle')} back={<Link to="/app/public-archives">{t('archives.backToLists')}</Link>} />
    <div className="archive-flow-banner">
      <span className="archive-flow-mark" aria-hidden="true">02—03</span>
      <div><Typography.Text strong>{t('archives.detailFlowTitle')}</Typography.Text><Typography.Text type="secondary">{t('archives.detailFlowHint')}</Typography.Text></div>
    </div>
    <AsyncContent loading={detail.loading} error={detail.error} onRetry={reload}>
      {detail.data && (() => {
        const list = detail.data;
        const publicUrl = list.displayAlias ? archiveAliasPublicUrl(list.displayAlias) : archiveListPublicUrl(list.id);
        const canManageContents = list.capabilities.canManageContents;
        const snapshotActions = (row: PublicArchiveSession) => {
          const index = list.sessions?.findIndex((item) => item.id === row.id) ?? -1;
          const sessions = [...(list.sessions ?? [])];
          const move = (offset: number) => {
            const target = index + offset;
            if (index < 0 || target < 0 || target >= sessions.length) return;
            const ordered = [...sessions];
            [ordered[index], ordered[target]] = [ordered[target], ordered[index]];
            void mutate(() => archiveApi.reorderSessions(listId, ordered.map((item) => item.id)));
          };
          return <Space wrap>
            <Button onClick={() => void mutate(() => archiveApi.refreshSession(listId, row.id))}>{t('archives.refreshSnapshot')}</Button>
            <Button disabled={index <= 0} onClick={() => move(-1)}>{t('archives.moveUp')}</Button>
            <Button disabled={index < 0 || index >= sessions.length - 1} onClick={() => move(1)}>{t('archives.moveDown')}</Button>
            <Popconfirm title={t('archives.removeSnapshotConfirm')} onConfirm={() => void mutate(() => archiveApi.removeSession(listId, row.id))}>
              <Button danger>{t('common.delete')}</Button>
            </Popconfirm>
          </Space>;
        };
        const accountCard = (kind: 'members' | 'sources', rows: PublicArchiveListUser[]) => <Card className="surface" title={kind === 'members' ? t('archives.members') : t('archives.sources')}>
          <Typography.Paragraph type="secondary">{kind === 'members' ? t('archives.membersHint') : t('archives.sourcesHint')}</Typography.Paragraph>
          <Space.Compact style={{ width: '100%', marginBottom: 12 }}><Select showSearch value={candidateKind === kind ? candidateId[kind] : undefined} filterOption={false} onSearch={(value) => { setCandidateKind(kind); setCandidateQuery(value); setCandidateId((current) => ({ ...current, [kind]: undefined })); }} onChange={(value) => { setCandidateKind(kind); setCandidateId((current) => ({ ...current, [kind]: value })); }} options={(candidateKind === kind ? candidates.data?.items ?? [] : []).map((item) => ({ value: item.userId, label: item.username }))} placeholder={t('archives.searchAccounts')} /><Button disabled={!candidateId[kind]} onClick={() => void mutate(() => kind === 'members' ? archiveApi.addMember(listId, candidateId.members!) : archiveApi.addSource(listId, candidateId.sources!))}>{t('archives.add')}</Button></Space.Compact>
          <Space.Compact style={{ width: '100%', marginBottom: 12 }}><Input aria-label={t('archives.addByExactUsername')} value={username[kind]} onChange={(event) => setUsername((current) => ({ ...current, [kind]: event.target.value }))} /><Button disabled={!username[kind].trim()} onClick={() => void mutate(async () => { if (kind === 'members') await archiveApi.addMemberByUsername(listId, username.members.trim()); else await archiveApi.addSourceByUsername(listId, username.sources.trim()); setUsername((current) => ({ ...current, [kind]: '' })); })}>{t('archives.addUsername')}</Button></Space.Compact>
          <ResponsiveTable<PublicArchiveListUser> rowKey="userId" size="small" dataSource={rows} pagination={false} columns={[{ title: t('archives.username'), dataIndex: 'username' }, { title: t('common.actions'), render: (_: unknown, row) => <Button danger onClick={() => void mutate(() => kind === 'members' ? archiveApi.removeMember(listId, row.userId) : archiveApi.removeSource(listId, row.userId))}>{t('common.delete')}</Button> }]} />
        </Card>;
        return <Space orientation="vertical" size="large" style={{ width: '100%' }}>
          <Card className="surface archive-detail-overview">
            <div className="archive-detail-overview-main">
              <div className="archive-detail-status">
                <Typography.Text type="secondary">{t('archives.owner')}: <span>{list.ownerUsername}</span></Typography.Text>
                <Tag color={list.isPublished ? 'green' : 'default'}>{list.isPublished ? t('archives.published') : t('archives.unpublished')}</Tag>
              </div>
              {canManageContents && <Button type="primary" loading={publishing} onClick={() => void togglePublished(list.isPublished)}>{list.isPublished ? t('archives.unpublish') : t('archives.publish')}</Button>}
            </div>
            {list.isPublished && <div className="archive-detail-public-address">
              <div className="archive-detail-address-copy">
                <Typography.Text type="secondary">{t('archives.publicAddress')}</Typography.Text>
                <Typography.Text className="archive-address-value">{`${window.location.origin}${publicUrl}`}</Typography.Text>
              </div>
              <div className="archive-detail-address-actions">
                <Button icon={<CopyOutlined />} onClick={() => void copy(publicUrl)}>{t('archives.copyPublicLink')}</Button>
                <Button icon={<LinkOutlined />} href={publicUrl} target="_blank">{t('archives.openPublicPage')}</Button>
              </div>
            </div>}
            <div className="archive-detail-snapshot-count">
              <Typography.Text strong>{t('archives.snapshotCount', { count: list.sessions?.length ?? 0 })}</Typography.Text>
            </div>
          </Card>
          <Card className="surface" title={t('archives.publicContent')} extra={canManageContents ? <Button type="primary" icon={<PlusOutlined />} onClick={() => { setSelectedSessions(new Map()); setPickerOpen(true); }}>{t('archives.addSessions')}</Button> : undefined}>
            {list.sessions?.length ? (
              mobile ? (
                <List
                  className="session-mobile-list"
                  dataSource={list.sessions}
                  renderItem={(row) => <List.Item>
                    <Card className="session-mobile-card" size="small">
                      <Space orientation="vertical" size={8} style={{ width: '100%' }}>
                        <Typography.Text strong>{row.title}</Typography.Text>
                        <Typography.Text type="secondary">{t('sessions.logCount', { count: row.logCount })} · {new Date(row.snapshotAt).toLocaleString(locale)}</Typography.Text>
                        <Tag color={row.sourceStatus === 'active' ? 'blue' : 'default'}>{row.sourceStatus === 'active' ? t('archives.activeAtSnapshot') : t('archives.closedAtSnapshot')}</Tag>
                        {canManageContents && snapshotActions(row)}
                      </Space>
                    </Card>
                  </List.Item>}
                />
              ) : (
                <Table<PublicArchiveSession> rowKey="id" dataSource={list.sessions} pagination={false} locale={{ emptyText: t('archives.snapshotUnavailable') }} columns={[
                  { title: t('sessions.session'), dataIndex: 'title' },
                  { title: t('sessions.logs'), dataIndex: 'logCount', width: 100 },
                  { title: t('archives.snapshotTime'), dataIndex: 'snapshotAt', width: 190, render: (value) => new Date(value).toLocaleString(locale) },
                  { title: t('archives.sourceStatus'), dataIndex: 'sourceStatus', width: 150, render: (value: PublicArchiveSession['sourceStatus']) => <Tag color={value === 'active' ? 'blue' : 'default'}>{value === 'active' ? t('archives.activeAtSnapshot') : t('archives.closedAtSnapshot')}</Tag> },
                  { title: t('common.actions'), render: (_: unknown, row) => canManageContents && snapshotActions(row) },
                ]} />
              )
            ) : <div className="empty-state">{t('archives.snapshotUnavailable')}</div>}
            {!list.sessions?.length && canManageContents && <Typography.Paragraph type="secondary" style={{ textAlign: 'center' }}>{t('archives.noContentHint')}</Typography.Paragraph>}
          </Card>
          {canManageAccounts && <div>
            <Typography.Title level={4} style={{ marginTop: 0 }}>{t('archives.accessTitle')}</Typography.Title>
            <Typography.Paragraph type="secondary">{t('archives.membersSourcesHint')}</Typography.Paragraph>
            <Space orientation="vertical" size="large" style={{ width: '100%' }}>
              {accountCard('members', members.data ?? [])}
              {accountCard('sources', sources.data ?? [])}
            </Space>
          </div>}
        </Space>;
      })()}
    </AsyncContent>
    <Modal width="min(860px, calc(100vw - 24px))" open={pickerOpen} title={t('archives.addSessions')} onCancel={() => { setPickerOpen(false); setSelectedSessions(new Map()); }} onOk={() => void addSelectedSessions()} confirmLoading={addingSessions} okButtonProps={{ disabled: !selectedSessions.size }} okText={t('archives.addSelected', { count: selectedSessions.size })}>
      <Typography.Paragraph type="secondary">{t('archives.pickerHint')}</Typography.Paragraph>
      <Typography.Paragraph type="secondary">{t('archives.selectedCount', { count: selectedSessions.size })}</Typography.Paragraph>
      <Select allowClear value={source} onChange={(value) => { setSource(value); setAvailablePage(1); }} options={[{ value: 'collaboration', label: t('sessionSource.collaboration') }, { value: 'personal', label: t('sessionSource.personal') }]} style={{ width: 'min(180px, 100%)', marginBottom: 16 }} />
      <AsyncContent loading={available.loading} error={available.error} empty={!available.loading && !available.data?.items.length} onRetry={available.reload}>
        <Table<AvailableArchiveSourceSession> rowKey={archiveSourceSessionKey} rowSelection={{ selectedRowKeys: [...selectedSessions.keys()], getCheckboxProps: (row) => { const key = archiveSourceSessionKey(row); const alreadyAdded = detail.data?.sessions?.some((session) => session.sourceUserId === row.ownerUserId && session.sourceKind === row.source && session.sourceSessionId === row.sessionId); return { disabled: alreadyAdded || (!selectedSessions.has(key) && selectedSessions.size >= 100) }; }, onChange: (_, rows) => { const currentItems = available.data?.items ?? []; const currentKeys = new Set(currentItems.map(archiveSourceSessionKey)); setSelectedSessions((current) => { const next = new Map(current); for (const key of currentKeys) next.delete(key); for (const row of rows) { const key = archiveSourceSessionKey(row); if (currentKeys.has(key)) next.set(key, row); } return next; }); } }} dataSource={available.data?.items} pagination={{ current: availablePage, pageSize: 25, total: available.data?.total, onChange: (next) => setAvailablePage(next) }} scroll={{ x: 620 }} columns={[{ title: t('sessions.session'), dataIndex: 'title' }, { title: t('archives.sourceStatus'), dataIndex: 'status', width: 140, render: (value: AvailableArchiveSourceSession['status']) => <Tag color={value === 'active' ? 'blue' : 'default'}>{value === 'active' ? t('archives.activeSession') : t('archives.closedSession')}</Tag> }, { title: t('sessions.logs'), dataIndex: 'logCount', width: 100 }, { title: t('archives.owner'), dataIndex: 'ownerUsername' }]} />
      </AsyncContent>
    </Modal>
  </>;
}
