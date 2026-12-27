import { DeleteOutlined, LinkOutlined, LockOutlined, ReloadOutlined, SaveOutlined } from '@ant-design/icons';
import { Alert, Button, Card, Form, Input, Popconfirm, Tag, Typography, message } from 'antd';
import { useState } from 'react';
import { useAuth } from '../../AuthContext';
import { ApiError, accountApi, type DeviceSession } from '../../api';
import { AsyncContent } from '../../components/AsyncContent';
import { ResponsiveTable } from '../../components/ResponsiveTable';
import { PageHeader } from '../../components/PageHeader';
import { useAsync } from '../../hooks/useAsync';
import { useI18n } from '../../useI18n';
import { useNavigate } from 'react-router-dom';

export default function AccountPage() {
  const { user, refreshUser, logout } = useAuth();
  const navigate = useNavigate();
  const { t, locale } = useI18n();
  const [messageApi, contextHolder] = message.useMessage();
  const [profileForm] = Form.useForm<{ username: string; currentPassword: string }>();
  const [profileSaving, setProfileSaving] = useState(false);
  const account = useAsync(accountApi.profile, []);
  const devices = useAsync(accountApi.devices, []);
  const saveProfile = async ({ username, currentPassword }: { username: string; currentPassword: string }) => {
    setProfileSaving(true);
    try {
      await accountApi.updateProfile(username.trim(), currentPassword);
      await refreshUser();
      profileForm.setFieldValue('currentPassword', '');
      messageApi.success(t('settings.applied'));
    } catch (reason) {
      messageApi.error(reason instanceof ApiError ? `${reason.message} (${reason.code})` : t('error.default'));
    } finally { setProfileSaving(false); }
  };
  const changePassword = async ({ currentPassword, newPassword }: { currentPassword: string; newPassword: string }) => {
    await accountApi.changePassword(currentPassword, newPassword);
    messageApi.success(t('settings.applied'));
    await logout();
    navigate('/login', { replace: true });
  };
  return (
    <>
      {contextHolder}
      <PageHeader title={t('account.title')} description={t('account.description')} />
      {user?.mustChangePassword && <Alert type="warning" showIcon message={t('account.security')} description={t('account.newPassword')} style={{ marginBottom: 16 }} />}
      <Card className="surface account-connect-card" title={t('account.connectTitle')} extra={<Button type="primary" icon={<LinkOutlined />} onClick={() => navigate('/connect')}>{t('account.connectAction')}</Button>} style={{ marginBottom: 16 }}>
        <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>{t('account.connectHint')}</Typography.Paragraph>
      </Card>
      <div className="content-grid">
        <Card className="surface" title={t('account.profile')}>
          <Form form={profileForm} layout="vertical" initialValues={{ username: user?.username }} onFinish={saveProfile}>
            <Form.Item label={t('auth.username')} name="username" extra={t('auth.usernameIdentityHint')} rules={[{ required: true }, { min: 3 }, { max: 64 }]}><Input autoCapitalize="none" /></Form.Item>
            <Form.Item label={t('account.currentPassword')} name="currentPassword" rules={[{ required: true }]}><Input.Password prefix={<LockOutlined />} autoComplete="current-password" /></Form.Item>
            <Button type="primary" htmlType="submit" icon={<SaveOutlined />} loading={profileSaving}>{t('common.save')}</Button>
          </Form>
        </Card>
        <Card className="surface" title={t('account.security')}>
          <Form layout="vertical" onFinish={changePassword}>
            <Form.Item label={t('account.currentPassword')} name="currentPassword" rules={[{ required: true }]}><Input.Password prefix={<LockOutlined />} /></Form.Item>
            <Form.Item label={t('account.newPassword')} name="newPassword" rules={[{ required: true }, { min: 8 }, { max: 128 }]}><Input.Password prefix={<LockOutlined />} /></Form.Item>
            <Button type="primary" htmlType="submit" icon={<SaveOutlined />}>{t('common.save')}</Button>
          </Form>
        </Card>
      </div>
      <Card className="surface table-card" title={t('account.devices')} extra={<Button type="text" icon={<ReloadOutlined />} onClick={() => { account.reload(); devices.reload(); }}>{t('common.refresh')}</Button>} style={{ marginTop: 16 }}>
        <AsyncContent loading={devices.loading || account.loading} error={devices.error ?? account.error} empty={!devices.loading && !account.loading && !devices.data?.items.length} onRetry={() => { account.reload(); devices.reload(); }}>
          <ResponsiveTable<DeviceSession> rowKey="id" dataSource={devices.data?.items ?? []} scroll={{ x: 980 }} columns={[
            { title: t('account.device'), dataIndex: 'deviceId', width: 280, render: (value: string | null, row) => <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, whiteSpace: 'normal' }}><span className="identifier-value">{value ?? '—'}</span>{row.current && <Tag color="blue">{t('account.current')}</Tag>}</div> },
            { title: 'User-Agent', dataIndex: 'userAgent', width: 260, ellipsis: true },
            { title: t('account.lastUsed'), dataIndex: 'lastUsedAt', width: 190, render: (value: string | null) => value ? new Date(value).toLocaleString(locale) : '—' },
            { title: t('account.expires'), dataIndex: 'expiresAt', width: 190, render: (value: string) => account.data?.loginNeverExpires ? <Tag color="blue">{t('account.neverExpires')}</Tag> : new Date(value).toLocaleString(locale) },
            { title: t('common.actions'), width: 110, render: (_, row) => row.current ? null : <Popconfirm title={t('common.revoke')} onConfirm={async () => { await accountApi.revokeDevice(row.id); devices.reload(); }}><Button danger type="text" icon={<DeleteOutlined />}>{t('common.revoke')}</Button></Popconfirm> },
          ]} pagination={false} />
        </AsyncContent>
      </Card>
    </>
  );
}
