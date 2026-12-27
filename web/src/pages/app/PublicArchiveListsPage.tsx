import { CopyOutlined, DeleteOutlined, EditOutlined, LinkOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import { Alert, Button, Card, Form, Input, List, Modal, Popconfirm, Space, Table, Tag, Typography, message } from 'antd';
import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { ApiError, archiveApi } from '../../api';
import { AsyncContent } from '../../components/AsyncContent';
import { PageHeader } from '../../components/PageHeader';
import { useAsync } from '../../hooks/useAsync';
import { useMobileLayout } from '../../hooks/useMobileLayout';
import type { PublicArchiveList } from '../../types';
import { useI18n } from '../../useI18n';
import { archiveAliasPublicUrl, archiveListPublicUrl } from '../../utils/publicArchiveUrls';

function errorMessage(error: unknown, fallback: string) {
  return error instanceof ApiError ? `${error.message} (${error.code})` : error instanceof Error ? error.message : fallback;
}

export default function PublicArchiveListsPage({ embedded = false }: { embedded?: boolean } = {}) {
  const { t } = useI18n();
  const mobile = useMobileLayout();
  const [messageApi, contextHolder] = message.useMessage();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [editor, setEditor] = useState<PublicArchiveList | 'new' | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [form] = Form.useForm<{ title: string }>();
  const lists = useAsync(() => archiveApi.list({ page, pageSize }), [page, pageSize]);

  useEffect(() => {
    if (lists.data?.total && !lists.data.items.length && page > 1) setPage((current) => Math.min(current - 1, lists.data!.totalPages || 1));
  }, [lists.data, page]);

  const copy = async (path: string) => {
    try {
      if (!window.navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await window.navigator.clipboard.writeText(`${window.location.origin}${path}`);
      messageApi.success(t('common.copied'));
    } catch { messageApi.error(t('error.default')); }
  };
  const save = async () => {
    const { title } = await form.validateFields();
    try {
      if (editor === 'new') await archiveApi.create(title.trim());
      else if (editor) await archiveApi.update(editor.id, title.trim());
      setEditor(null);
      form.resetFields();
      lists.reload();
    } catch (error) { messageApi.error(errorMessage(error, t('error.default'))); }
  };
  const remove = async (listId: string) => {
    try { await archiveApi.remove(listId); lists.reload(); } catch (error) { messageApi.error(errorMessage(error, t('error.default'))); }
  };
  const togglePublished = async (row: PublicArchiveList) => {
    setPublishError(null);
    try {
      if (row.isPublished) await archiveApi.unpublish(row.id);
      else await archiveApi.publish(row.id);
      lists.reload();
    } catch (error) {
      if (error instanceof ApiError && error.code === 'ARCHIVE_LIST_EMPTY') setPublishError(t('archives.emptyPublishError'));
      else messageApi.error(errorMessage(error, t('error.default')));
    }
  };
  const publicUrl = (row: PublicArchiveList) =>
    row.displayAlias ? archiveAliasPublicUrl(row.displayAlias) : archiveListPublicUrl(row.id);
  const actionsFor = (row: PublicArchiveList) => {
    const url = publicUrl(row);
    return <Space wrap>
      <Button onClick={() => void togglePublished(row)}>{row.isPublished ? t('archives.unpublish') : t('archives.publish')}</Button>
      {row.isPublished && <>
        <Button icon={<CopyOutlined />} onClick={() => void copy(url)}>{t('archives.copyPublicLink')}</Button>
        <Button icon={<LinkOutlined />} href={url} target="_blank">{t('archives.openPublicPage')}</Button>
      </>}
      <Button icon={<EditOutlined />} onClick={() => { form.setFieldValue('title', row.title); setEditor(row); }}>{t('common.edit')}</Button>
      <Popconfirm title={t('archives.deleteConfirm')} onConfirm={() => void remove(row.id)}>
        <Button danger icon={<DeleteOutlined />}>{t('common.delete')}</Button>
      </Popconfirm>
    </Space>;
  };

  return <>{contextHolder}
    {!embedded && <PageHeader title={t('archives.memberTitle')} description={t('archives.memberDescription')} actions={<Button type="primary" icon={<PlusOutlined />} onClick={() => { form.resetFields(); setEditor('new'); }}>{t('archives.create')}</Button>} />}
    <Alert type="info" showIcon message={t('archives.flowHint')} style={{ marginBottom: 16 }} />
    {publishError && <Alert type="error" showIcon title={publishError} closable onClose={() => setPublishError(null)} style={{ marginBottom: 16 }} />}
    <Card className="surface table-card" title={t('archives.lists')} extra={<Space wrap>{embedded && <Button type="primary" icon={<PlusOutlined />} onClick={() => { form.resetFields(); setEditor('new'); }}>{t('archives.create')}</Button>}<Button icon={<ReloadOutlined />} onClick={lists.reload}>{t('common.refresh')}</Button></Space>}>
      <AsyncContent loading={lists.loading} error={lists.error} empty={!lists.loading && !lists.data?.items.length} onRetry={lists.reload}>
        {mobile ? (
          <List<PublicArchiveList>
            className="session-mobile-list"
            dataSource={lists.data?.items ?? []}
            pagination={{
              current: page,
              pageSize,
              total: lists.data?.total ?? 0,
              showSizeChanger: false,
              onChange: (next) => setPage(next),
            }}
            renderItem={(row) => (
              <List.Item>
                <Card className="session-mobile-card" size="small">
                  <Space orientation="vertical" size={10} style={{ width: '100%' }}>
                    <Space wrap>
                      <Link to={`/app/public-archives/${row.id}`}><Typography.Text strong>{row.title}</Typography.Text></Link>
                      <Tag color={row.isPublished ? 'green' : 'default'}>{row.isPublished ? t('archives.published') : t('archives.unpublished')}</Tag>
                    </Space>
                    <Typography.Text type="secondary">{t('archives.owner')}: {row.ownerUsername}</Typography.Text>
                    {row.isPublished && (
                      <Typography.Text copyable={{ text: `${window.location.origin}${publicUrl(row)}` }}>
                        {publicUrl(row)}
                      </Typography.Text>
                    )}
                    {actionsFor(row)}
                  </Space>
                </Card>
              </List.Item>
            )}
          />
        ) : (
          <Table<PublicArchiveList> rowKey="id" dataSource={lists.data?.items} scroll={{ x: 950 }} pagination={{ current: page, pageSize, total: lists.data?.total, onChange: (next, size) => { setPage(next); setPageSize(size); } }} columns={[
            { title: t('common.name'), dataIndex: 'title', render: (title: string, row) => <Link to={`/app/public-archives/${row.id}`}>{title}</Link> },
            { title: t('archives.owner'), dataIndex: 'ownerUsername' },
            { title: t('archives.publicAddress'), dataIndex: 'displayAlias', render: (alias: string | undefined, row) => row.isPublished ? (alias ? <Tag>{alias}</Tag> : archiveListPublicUrl(row.id)) : '—' },
            { title: t('common.status'), dataIndex: 'isPublished', render: (published: boolean) => <Tag color={published ? 'green' : 'default'}>{published ? t('archives.published') : t('archives.unpublished')}</Tag> },
            { title: t('common.actions'), width: 390, render: (_: unknown, row) => actionsFor(row) },
          ]} />
        )}
      </AsyncContent>
    </Card>
    <Modal open={editor !== null} title={editor === 'new' ? t('archives.create') : t('archives.editTitle')} onCancel={() => setEditor(null)} onOk={() => void save()} okText={editor === 'new' ? t('common.create') : t('common.save')}><Form form={form} layout="vertical"><Form.Item name="title" label={t('archives.title')} rules={[{ required: true }]}><Input autoFocus maxLength={256} /></Form.Item></Form></Modal>
  </>;
}
