import { CopyOutlined, DeleteOutlined, EditOutlined, ReloadOutlined } from '@ant-design/icons';
import { Alert, Button, Card, Form, Input, List, Modal, Popconfirm, Space, Table, Tag, Typography, message } from 'antd';
import { useEffect, useState } from 'react';
import { adminArchiveApi, ApiError, archiveApi } from '../../api';
import { AsyncContent } from '../../components/AsyncContent';
import { PageHeader } from '../../components/PageHeader';
import { useAsync } from '../../hooks/useAsync';
import { useMobileLayout } from '../../hooks/useMobileLayout';
import type { PublicArchiveList } from '../../types';
import { useI18n } from '../../useI18n';
import { archiveAliasPublicUrl } from '../../utils/publicArchiveUrls';

export default function PublicArchiveListsPage() {
  const { t } = useI18n();
  const mobile = useMobileLayout();
  const [messageApi, contextHolder] = message.useMessage();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const lists = useAsync(() => archiveApi.list({ page, pageSize }), [page, pageSize]);
  const [editing, setEditing] = useState<PublicArchiveList | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [form] = Form.useForm<{ alias: string }>();
  const refresh = () => lists.reload();
  const errorText = (error: unknown) => error instanceof ApiError ? `${error.message} (${error.code})` : error instanceof Error ? error.message : (error as { message?: string })?.message ?? t('error.default');
  const save = async () => { if (!editing) return; const { alias } = await form.validateFields(); setServerError(null); try { await adminArchiveApi.setAlias(editing.id, alias); setEditing(null); refresh(); } catch (error) { setServerError(errorText(error)); } };
  const copy = async (path: string) => {
    try {
      if (!window.navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await window.navigator.clipboard.writeText(`${window.location.origin}${path}`);
      messageApi.success(t('common.copied'));
    } catch { messageApi.error(t('error.default')); }
  };
  useEffect(() => {
    if (lists.data?.total && !lists.data.items.length && page > 1) setPage((current) => Math.min(current - 1, lists.data!.totalPages || 1));
  }, [lists.data, page]);
  const actionsFor = (row: PublicArchiveList) => (
    <Space wrap>
      <Button icon={<EditOutlined />} onClick={() => { form.setFieldValue('alias', row.displayAlias ?? ''); setServerError(null); setEditing(row); }}>{row.displayAlias ? t('archives.replaceAlias') : t('archives.setAlias')}</Button>
      {row.displayAlias && <Button icon={<CopyOutlined />} onClick={() => void copy(archiveAliasPublicUrl(row.displayAlias!))}>{t('archives.copyPublicLink')}</Button>}
      {row.displayAlias && <Popconfirm title={t('archives.deleteAliasConfirm')} onConfirm={() => void adminArchiveApi.removeAlias(row.id).then(refresh).catch((error) => messageApi.error(errorText(error)))}><Button danger icon={<DeleteOutlined />}>{t('common.delete')}</Button></Popconfirm>}
    </Space>
  );
  const statusTag = (published: boolean) => <Tag color={published ? 'green' : 'default'}>{published ? t('archives.published') : t('archives.unpublished')}</Tag>;
  return <>{contextHolder}
    <PageHeader title={t('archives.adminTitle')} description={t('archives.adminDescription')} actions={<Button icon={<ReloadOutlined />} onClick={refresh}>{t('common.refresh')}</Button>} />
    <Card className="surface table-card">
      <AsyncContent loading={lists.loading} error={lists.error} empty={!lists.loading && !lists.data?.items.length} onRetry={refresh}>
        {mobile ? (
          <List<PublicArchiveList>
            className="session-mobile-list"
            dataSource={lists.data?.items ?? []}
            pagination={{ current: page, pageSize, total: lists.data?.total ?? 0, showSizeChanger: false, onChange: (next) => setPage(next) }}
            renderItem={(row) => (
              <List.Item>
                <Card className="session-mobile-card" size="small">
                  <Space orientation="vertical" size={8} style={{ width: '100%' }}>
                    <Space wrap><Typography.Text strong>{row.title}</Typography.Text>{statusTag(row.isPublished)}</Space>
                    <Typography.Text type="secondary">{t('archives.owner')}: {row.ownerUsername}</Typography.Text>
                    {row.displayAlias && <Typography.Text>{t('archives.alias')}: {row.displayAlias}</Typography.Text>}
                    {actionsFor(row)}
                  </Space>
                </Card>
              </List.Item>
            )}
          />
        ) : (
          <Table<PublicArchiveList> rowKey="id" dataSource={lists.data?.items} scroll={{ x: 800 }} columns={[
            { title: t('common.name'), dataIndex: 'title' },
            { title: t('archives.owner'), dataIndex: 'ownerUsername' },
            { title: t('common.status'), dataIndex: 'isPublished', render: (published: boolean) => statusTag(published) },
            { title: t('archives.alias'), dataIndex: 'displayAlias', render: (alias: string | undefined) => alias ?? '-' },
            { title: t('common.actions'), width: 320, render: (_: unknown, row) => actionsFor(row) },
          ]} pagination={{ current: page, pageSize, total: lists.data?.total, onChange: (next, size) => { setPage(next); setPageSize(size); } }} />
        )}
      </AsyncContent>
    </Card>
    <Modal open={Boolean(editing)} title={t('archives.setAlias')} onCancel={() => setEditing(null)} onOk={() => void save()} okText={t('common.save')}><Form form={form} layout="vertical"><Form.Item name="alias" label={t('archives.alias')} rules={[{ required: true }]}><Input autoFocus maxLength={63} /></Form.Item></Form>{serverError && <Alert type="error" showIcon title={serverError} />}</Modal>
  </>;
}
