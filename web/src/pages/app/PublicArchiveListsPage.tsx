import { ArrowRightOutlined, CopyOutlined, DeleteOutlined, EditOutlined, LinkOutlined, MoreOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import { Button, Card, Dropdown, Form, Input, Modal, Pagination, Space, Tag, Typography, message, type MenuProps } from 'antd';
import { Link, useNavigate } from 'react-router-dom';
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
  const navigate = useNavigate();
  const [messageApi, contextHolder] = message.useMessage();
  const [page, setPage] = useState(1);
  const pageSize = 25;
  const [editor, setEditor] = useState<PublicArchiveList | 'new' | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PublicArchiveList | null>(null);
  const [deleting, setDeleting] = useState(false);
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
  const remove = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await archiveApi.remove(deleteTarget.id);
      setDeleteTarget(null);
      lists.reload();
    } catch (error) {
      messageApi.error(errorMessage(error, t('error.default')));
    } finally {
      setDeleting(false);
    }
  };
  const publicUrl = (row: PublicArchiveList) =>
    row.displayAlias ? archiveAliasPublicUrl(row.displayAlias) : archiveListPublicUrl(row.id);
  const actionsFor = (row: PublicArchiveList) => {
    const url = publicUrl(row);
    const menuItems: MenuProps['items'] = [
      { key: 'edit', icon: <EditOutlined />, label: t('common.edit') },
      { key: 'delete', danger: true, icon: <DeleteOutlined />, label: t('common.delete') },
    ];
    return <div className="archive-list-card-actions">
      <Button type="primary" icon={<ArrowRightOutlined />} onClick={() => navigate(`/app/public-archives/${row.id}`)}>{t('archives.manage')}</Button>
      {row.isPublished && <Button icon={<LinkOutlined />} href={url} target="_blank">{t('archives.openPublicPage')}</Button>}
      <Dropdown menu={{ items: menuItems, onClick: ({ key }) => {
        if (key === 'edit') {
          form.setFieldValue('title', row.title);
          setEditor(row);
        } else if (key === 'delete') {
          setDeleteTarget(row);
        }
      } }} trigger={['click']}>
        <Button aria-label={t('common.actions')} icon={<MoreOutlined />} />
      </Dropdown>
    </div>;
  };

  return <>{contextHolder}
    {!embedded && <PageHeader title={t('archives.memberTitle')} description={t('archives.memberDescription')} actions={<Button type="primary" icon={<PlusOutlined />} onClick={() => { form.resetFields(); setEditor('new'); }}>{t('archives.create')}</Button>} />}
    <div className="archive-flow-banner">
      <span className="archive-flow-mark" aria-hidden="true">01—03</span>
      <div><Typography.Text strong>{t('archives.flowTitle')}</Typography.Text><Typography.Text type="secondary">{t('archives.flowHint')}</Typography.Text></div>
    </div>
    <Card className="surface table-card" title={t('archives.lists')} extra={<Space wrap>{embedded && <Button type="primary" icon={<PlusOutlined />} onClick={() => { form.resetFields(); setEditor('new'); }}>{t('archives.create')}</Button>}<Button icon={<ReloadOutlined />} onClick={lists.reload}>{t('common.refresh')}</Button></Space>}>
      <AsyncContent loading={lists.loading} error={lists.error} empty={!lists.loading && !lists.data?.items.length} onRetry={lists.reload}>
        <div className={`archive-list-grid${mobile ? ' archive-list-grid-mobile' : ''}`}>
          {(lists.data?.items ?? []).map((row) => (
            <Card key={row.id} className="surface archive-list-card">
              <div className="archive-list-card-heading">
                <Link to={`/app/public-archives/${row.id}`}><Typography.Title level={4}>{row.title}</Typography.Title></Link>
                <Tag color={row.isPublished ? 'green' : 'default'}>{row.isPublished ? t('archives.published') : t('archives.unpublished')}</Tag>
              </div>
              <Typography.Text type="secondary">{t('archives.owner')}: {row.ownerUsername}</Typography.Text>
              {row.isPublished && <div className="archive-list-public-address">
                <Typography.Text type="secondary">{t('archives.publicAddress')}</Typography.Text>
                <Typography.Text className="archive-address-value">{`${window.location.origin}${publicUrl(row)}`}</Typography.Text>
                <Button size="small" icon={<CopyOutlined />} onClick={() => void copy(publicUrl(row))}>{t('archives.copyPublicLink')}</Button>
              </div>}
              {actionsFor(row)}
            </Card>
          ))}
        </div>
        {(lists.data?.total ?? 0) > pageSize && <div className="archive-list-pagination">
          <Pagination current={page} pageSize={pageSize} total={lists.data?.total ?? 0} showSizeChanger={false} onChange={setPage} />
        </div>}
      </AsyncContent>
    </Card>
    <Modal open={editor !== null} title={editor === 'new' ? t('archives.create') : t('archives.editTitle')} onCancel={() => setEditor(null)} onOk={() => void save()} okText={editor === 'new' ? t('common.create') : t('common.save')}><Form form={form} layout="vertical"><Form.Item name="title" label={t('archives.title')} rules={[{ required: true }]}><Input autoFocus maxLength={256} /></Form.Item></Form></Modal>
    <Modal open={deleteTarget !== null} title={t('archives.deleteConfirm')} onCancel={() => setDeleteTarget(null)} onOk={() => void remove()} confirmLoading={deleting} okText={t('common.delete')} okButtonProps={{ danger: true }}>
      {deleteTarget && <Typography.Text strong>{deleteTarget.title}</Typography.Text>}
    </Modal>
  </>;
}
