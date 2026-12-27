import { Alert, Button, Form, Input, Modal } from 'antd';
import { useEffect, useState, type ReactNode } from 'react';
import { adminApi, adminElevationRemainingSeconds } from '../api';
import { useI18n } from '../useI18n';
import { adminErrorMessage, isElevationError } from '../utils/adminActionError';

export interface AdminReauthInput {
  password?: string;
  reason: string;
  confirmation?: string;
}

interface AdminReauthModalProps {
  open: boolean;
  title: ReactNode;
  okText: ReactNode;
  danger?: boolean;
  requireReason?: boolean;
  confirmationWord?: string;
  onCancel: () => void;
  onSubmit: (input: AdminReauthInput) => Promise<void>;
  children?: ReactNode;
}

interface ReauthValues {
  password?: string;
  reason?: string;
  confirmation?: string;
}

/**
 * The single re-authentication dialog for admin actions. Reuses the server's
 * five-minute elevation, still requires an audit reason, and keeps a failed
 * submission open with a localized explanation.
 */
export function AdminReauthModal({
  open,
  title,
  okText,
  danger = false,
  requireReason = true,
  confirmationWord,
  onCancel,
  onSubmit,
  children,
}: AdminReauthModalProps) {
  const { t } = useI18n();
  const [form] = Form.useForm<ReauthValues>();
  const [needsPassword, setNeedsPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const remaining = adminElevationRemainingSeconds();
  const minutes = Math.max(1, Math.ceil(remaining / 60));

  useEffect(() => {
    if (!open) return;
    form.resetFields();
    setError(null);
    setNeedsPassword(adminElevationRemainingSeconds() <= 0);
  }, [open, form]);

  const submit = async () => {
    let values: ReauthValues;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }
    setWorking(true);
    setError(null);
    try {
      if (values.password) await adminApi.elevate(values.password);
      await onSubmit({
        password: values.password,
        reason: (values.reason ?? '').trim(),
        confirmation: values.confirmation,
      });
    } catch (failure) {
      if (isElevationError(failure)) {
        setNeedsPassword(true);
        setError(t('settings.elevationExpired'));
      } else {
        setError(adminErrorMessage(failure, t));
      }
    } finally {
      setWorking(false);
    }
  };

  return (
    <Modal
      open={open}
      title={title}
      okText={okText}
      cancelText={t('common.cancel')}
      okButtonProps={{ danger }}
      confirmLoading={working}
      closable={!working}
      maskClosable={!working}
      keyboard={!working}
      cancelButtonProps={{ disabled: working }}
      onOk={() => void submit()}
      onCancel={onCancel}
    >
      {children}
      {!needsPassword && (
        <Alert
          type="success"
          showIcon
          style={{ marginBottom: 16 }}
          message={t('settings.elevationVerified', { minutes })}
          action={<Button type="link" size="small" onClick={() => setNeedsPassword(true)}>{t('settings.elevationReverify')}</Button>}
        />
      )}
      {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} />}
      <Alert type="warning" showIcon message={t('admin.reauthenticateHint')} style={{ marginBottom: 16 }} />
      <Form form={form} layout="vertical">
        {needsPassword && (
          <Form.Item name="password" label={t('auth.password')} rules={[{ required: true }]}>
            <Input.Password autoComplete="current-password" />
          </Form.Item>
        )}
        {requireReason && (
          <Form.Item name="reason" label={t('admin.reason')} rules={[{ required: true }, { min: 3 }, { max: 1000 }]}>
            <Input.TextArea rows={3} maxLength={1000} showCount />
          </Form.Item>
        )}
        {confirmationWord && (
          <Form.Item
            name="confirmation"
            label={confirmationWord}
            rules={[{
              required: true,
              validator: (_, value) => value === confirmationWord
                ? Promise.resolve()
                : Promise.reject(new Error(t('backup.confirm'))),
            }]}
          >
            <Input autoComplete="off" placeholder={confirmationWord} />
          </Form.Item>
        )}
      </Form>
    </Modal>
  );
}
