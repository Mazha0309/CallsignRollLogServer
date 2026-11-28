import { DeleteOutlined, SaveOutlined } from '@ant-design/icons';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Switch,
  Tabs,
  Tag,
  Typography,
  message,
} from 'antd';
import type { FormInstance } from 'antd';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ApiError, adminApi, adminElevationRemainingSeconds } from '../../api';
import { AsyncContent } from '../../components/AsyncContent';
import { PageHeader } from '../../components/PageHeader';
import { useUnsavedChanges } from '../../components/UnsavedChangesProvider';
import { useAsync } from '../../hooks/useAsync';
import type { TranslationKey } from '../../i18n';
import { useI18n } from '../../useI18n';

type GroupKey = 'connect' | 'security' | 'limits' | 'llm';

interface OperationalForm {
  webClientUrl: string;
  officialSiteUrl: string;
  corsOrigins: string;
  accessTokenTtlSeconds: number;
  refreshTokenTtlSeconds: number;
  rateLimitEnabled: boolean;
  port: number;
  trustProxy: string;
  jsonBodyLimit: string;
  llmProvider: 'disabled' | 'openai-responses' | 'openai-chat' | 'anthropic';
  llmBaseUrl: string;
  llmModel: string;
  llmTimeoutSeconds: number;
  llmApiKey: string;
}

const GROUP_FIELDS: Record<GroupKey, readonly string[]> = {
  connect: ['webClientUrl', 'officialSiteUrl', 'corsOrigins'],
  security: ['accessTokenTtlSeconds', 'refreshTokenTtlSeconds'],
  limits: ['port', 'trustProxy', 'jsonBodyLimit', 'rateLimitEnabled'],
  llm: ['llmProvider', 'llmBaseUrl', 'llmModel', 'llmTimeoutSeconds'],
};

const RESTART_LABELS: Record<string, TranslationKey> = {
  port: 'settings.restartKeyPort',
  trustProxy: 'settings.restartKeyTrustProxy',
  jsonBodyLimit: 'settings.restartKeyJsonBodyLimit',
  rateLimitEnabled: 'settings.restartKeyRateLimit',
};
const SOURCE_LABELS: Record<string, TranslationKey> = {
  override: 'settings.sourceOverride',
  environment: 'settings.sourceEnvironment',
  default: 'settings.sourceDefault',
};
const SOURCE_COLORS: Record<string, string> = {
  override: 'blue',
  environment: 'gold',
  default: 'default',
};
const KNOWN_ERRORS: Record<string, TranslationKey> = {
  VALIDATION_FAILED: 'error.VALIDATION_FAILED',
  ADMIN_ELEVATION_REQUIRED: 'error.ADMIN_ELEVATION_REQUIRED',
  ADMIN_ELEVATION_INVALID: 'error.ADMIN_ELEVATION_INVALID',
  NETWORK_ERROR: 'error.NETWORK_ERROR',
  FORBIDDEN: 'error.FORBIDDEN',
  NOT_FOUND: 'error.NOT_FOUND',
};

type Pending =
  | { kind: 'operational'; group: GroupKey; values: OperationalForm }
  | { kind: 'registration'; enabled: boolean }
  | { kind: 'deleteKey' };

function buildUpdates(group: GroupKey, values: OperationalForm): Record<string, unknown> {
  const updates: Record<string, unknown> = {};
  const source = values as unknown as Record<string, unknown>;
  for (const key of GROUP_FIELDS[group]) {
    if (key === 'corsOrigins') {
      updates[key] = String(values.corsOrigins)
        .split(/\r?\n/)
        .map((item) => item.trim())
        .filter(Boolean);
    } else if (key === 'trustProxy') {
      const raw = String(values.trustProxy).trim().toLowerCase();
      updates[key] = raw === 'true' ? true : raw === 'false' ? false : Number(raw);
    } else {
      updates[key] = source[key];
    }
  }
  return updates;
}

function errorText(
  error: unknown,
  t: (key: TranslationKey, values?: Record<string, string | number>) => string,
): string {
  if (!(error instanceof ApiError)) return t('error.default');
  if (error.code === 'VALIDATION_FAILED') return `${t('error.VALIDATION_FAILED')} ${error.message}`;
  const key = KNOWN_ERRORS[error.code];
  return key ? t(key) : `${error.message} (${error.code})`;
}

function urlRule(message: string) {
  return {
    validator: (_: unknown, value: string | undefined) => {
      const trimmed = value?.trim() ?? '';
      if (!trimmed) return Promise.resolve();
      try {
        const url = new URL(trimmed);
        if (
          !['http:', 'https:'].includes(url.protocol) ||
          url.username ||
          url.password ||
          url.search ||
          url.hash
        ) {
          return Promise.reject(new Error(message));
        }
        return Promise.resolve();
      } catch {
        return Promise.reject(new Error(message));
      }
    },
  };
}

export default function AdminSettingsPage() {
  const { t } = useI18n();
  const basic = useAsync(adminApi.settings, []);
  const operational = useAsync(adminApi.operationalSettings, []);
  const llmCredential = useAsync(adminApi.llmCredential, []);
  const [messageApi, contextHolder] = message.useMessage();
  const { setGuard } = useUnsavedChanges();

  const [connectForm] = Form.useForm<OperationalForm>();
  const [securityForm] = Form.useForm<OperationalForm>();
  const [limitsForm] = Form.useForm<OperationalForm>();
  const [llmForm] = Form.useForm<OperationalForm>();
  const [registrationForm] = Form.useForm<{ registrationEnabled: boolean }>();
  const forms: Record<GroupKey, FormInstance<OperationalForm>> = {
    connect: connectForm,
    security: securityForm,
    limits: limitsForm,
    llm: llmForm,
  };

  const [activeTab, setActiveTab] = useState<GroupKey>('connect');
  const [dirty, setDirty] = useState<Record<GroupKey, boolean>>({
    connect: false,
    security: false,
    limits: false,
    llm: false,
  });
  const [registrationDirty, setRegistrationDirty] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [needsPassword, setNeedsPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reauthForm] = Form.useForm<{ password?: string; reason: string }>();

  const anyDirty = Object.values(dirty).some(Boolean) || registrationDirty;
  const dirtyRef = useRef(anyDirty);
  dirtyRef.current = anyDirty;
  useEffect(() => {
    setGuard(() => dirtyRef.current);
    return () => setGuard(null);
  }, [setGuard]);

  const effective = operational.data?.desired ?? {};
  const initial: OperationalForm = {
    webClientUrl: String(effective.webClientUrl ?? ''),
    officialSiteUrl: String(effective.officialSiteUrl ?? ''),
    corsOrigins: Array.isArray(effective.corsOrigins) ? effective.corsOrigins.join('\n') : '',
    accessTokenTtlSeconds: Number(effective.accessTokenTtlSeconds ?? 900),
    refreshTokenTtlSeconds: Number(effective.refreshTokenTtlSeconds ?? 2_592_000),
    rateLimitEnabled: Boolean(effective.rateLimitEnabled),
    port: Number(effective.port ?? 3000),
    trustProxy: String(effective.trustProxy ?? 'false'),
    jsonBodyLimit: String(effective.jsonBodyLimit ?? '1mb'),
    llmProvider: (effective.llmProvider as OperationalForm['llmProvider']) ?? 'disabled',
    llmBaseUrl: String(effective.llmBaseUrl ?? ''),
    llmModel: String(effective.llmModel ?? ''),
    llmTimeoutSeconds: Number(effective.llmTimeoutSeconds ?? 90),
    llmApiKey: '',
  };
  const sources: Record<string, 'override' | 'environment' | 'default'> = operational.data?.sources ?? {};
  const readOnly = operational.data?.readOnly ?? {};
  const secrets = (readOnly.secrets ?? {}) as Record<string, unknown>;

  const sourceTag = (key: string) => {
    const source = sources[key];
    const label = source ? SOURCE_LABELS[source] : undefined;
    return label ? (
      <Tag color={source ? SOURCE_COLORS[source] : 'default'} style={{ marginInlineStart: 8 }}>
        {t(label)}
      </Tag>
    ) : null;
  };
  const label = (key: string, text: string, restart = false): ReactNode => (
    <Space size={0} wrap>
      {text}
      {sourceTag(key)}
      {restart && <Tag color="orange" style={{ marginInlineStart: 8 }}>{t('settings.restartTag')}</Tag>}
    </Space>
  );

  const markDirty = (group: GroupKey) => {
    setDirty((value) => (value[group] ? value : { ...value, [group]: true }));
  };

  const openPending = (next: Pending) => {
    setNeedsPassword(adminElevationRemainingSeconds() <= 0);
    setPending(next);
    reauthForm.resetFields();
  };

  const applyGroupValues = (group: GroupKey, values: Record<string, unknown>) => {
    const next: Record<string, unknown> = {};
    for (const key of GROUP_FIELDS[group]) next[key] = values[key];
    if (group === 'llm') next.llmApiKey = '';
    forms[group].setFieldsValue(next as unknown as Partial<OperationalForm>);
  };

  const submit = async () => {
    if (!pending) return;
    let values: { password?: string; reason: string };
    try {
      values = await reauthForm.validateFields();
    } catch {
      return;
    }
    setSaving(true);
    try {
      if (values.password) await adminApi.elevate(values.password);
      const reason = values.reason.trim();
      if (pending.kind === 'registration') {
        await adminApi.updateSettings(pending.enabled, reason);
        registrationForm.setFieldsValue({ registrationEnabled: pending.enabled });
        setRegistrationDirty(false);
        basic.setData({ registrationEnabled: pending.enabled });
      } else if (pending.kind === 'deleteKey') {
        await adminApi.removeLlmCredential(reason);
        llmCredential.reload();
      } else {
        const result = await adminApi.updateOperationalSettings(buildUpdates(pending.group, pending.values), reason);
        if (pending.group === 'llm' && pending.values.llmApiKey.trim()) {
          await adminApi.updateLlmCredential(pending.values.llmApiKey.trim(), reason);
          llmCredential.reload();
        }
        applyGroupValues(pending.group, (result.effective ?? {}) as Record<string, unknown>);
        operational.setData((previous) => previous ? {
          ...previous,
          ...result,
          sources: result.sources ?? previous.sources,
        } : previous);
        setDirty((value) => ({ ...value, [pending.group]: false }));
      }
      messageApi.success(t('settings.applied'));
      setPending(null);
      reauthForm.resetFields();
    } catch (error) {
      if (
        error instanceof ApiError &&
        (error.code === 'ADMIN_ELEVATION_REQUIRED' || error.code === 'ADMIN_ELEVATION_INVALID')
      ) {
        setNeedsPassword(true);
        messageApi.error(t('settings.elevationExpired'));
      } else {
        messageApi.error(errorText(error, t));
      }
    } finally {
      setSaving(false);
    }
  };

  const remaining = adminElevationRemainingSeconds();
  const minutes = Math.max(1, Math.ceil(remaining / 60));
  const urlMessage = t('settings.urlInvalid');

  const operationalForm = (group: GroupKey, children: ReactNode) => (
    <Form<OperationalForm>
      form={forms[group]}
      layout="vertical"
      initialValues={initial}
      onValuesChange={() => markDirty(group)}
      onFinish={(values) => openPending({ kind: 'operational', group, values })}
    >
      {children}
      <Button type="primary" htmlType="submit" icon={<SaveOutlined />}>{t('common.save')}</Button>
    </Form>
  );

  const restartKeys = (operational.data?.restartRequiredKeys ?? [])
    .map((key) => (RESTART_LABELS[key] ? t(RESTART_LABELS[key]) : key))
    .join(', ');

  const tabs = [
    {
      key: 'connect',
      label: t('settings.groupConnect'),
      children: operationalForm('connect', <>
        <Typography.Paragraph type="secondary">{t('settings.sourceHint')}</Typography.Paragraph>
        <Form.Item name="webClientUrl" label={label('webClientUrl', t('connect.clientUrl'))} extra={t('connect.clientUrlHint')} rules={[urlRule(urlMessage)]}>
          <Input placeholder="https://log.example.com/" />
        </Form.Item>
        <Form.Item name="officialSiteUrl" label={label('officialSiteUrl', t('connect.officialSiteUrl'))} extra={t('connect.officialSiteUrlHint')} rules={[urlRule(urlMessage)]}>
          <Input placeholder="https://radio.example.org/" />
        </Form.Item>
        <Form.Item name="corsOrigins" label={label('corsOrigins', t('settings.corsOrigins'))}>
          <Input.TextArea rows={3} placeholder="https://example.com" />
        </Form.Item>
      </>),
    },
    {
      key: 'security',
      label: t('settings.groupSecurity'),
      children: <>
        <Card size="small" title={t('settings.registration')} style={{ marginBottom: 16 }}>
          <Form form={registrationForm} layout="vertical" initialValues={basic.data ?? undefined} onValuesChange={() => setRegistrationDirty(true)} onFinish={({ registrationEnabled }) => openPending({ kind: 'registration', enabled: registrationEnabled })}>
            <Form.Item name="registrationEnabled" label={t('settings.registration')} valuePropName="checked"><Switch /></Form.Item>
            <Typography.Paragraph type="secondary">{t('settings.registrationHint')}</Typography.Paragraph>
            <Button type="primary" htmlType="submit" icon={<SaveOutlined />}>{t('common.save')}</Button>
          </Form>
        </Card>
        {operationalForm('security', <>
          <Form.Item name="accessTokenTtlSeconds" label={label('accessTokenTtlSeconds', t('settings.accessTokenTtl'))} rules={[{ required: true }]}>
            <InputNumber min={60} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="refreshTokenTtlSeconds" label={label('refreshTokenTtlSeconds', t('settings.refreshTokenTtl'))} rules={[{ required: true }]}>
            <InputNumber min={60} style={{ width: '100%' }} />
          </Form.Item>
        </>)}
      </>,
    },
    {
      key: 'limits',
      label: t('settings.groupLimits'),
      children: operationalForm('limits', <>
        <Form.Item name="port" label={label('port', t('settings.port'), true)}>
          <InputNumber disabled={readOnly.containerMode === true} min={1} max={65535} style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="trustProxy" label={label('trustProxy', t('settings.trustProxy'), true)} extra={t('settings.trustProxyHint')}>
          <Input placeholder="false / 1 / 2" />
        </Form.Item>
        <Form.Item name="jsonBodyLimit" label={label('jsonBodyLimit', t('settings.jsonBodyLimit'), true)}>
          <Input placeholder="1mb" />
        </Form.Item>
        <Form.Item name="rateLimitEnabled" label={label('rateLimitEnabled', t('settings.rateLimit'), true)} valuePropName="checked">
          <Switch />
        </Form.Item>
      </>),
    },
    {
      key: 'llm',
      label: t('settings.groupLlm'),
      children: operationalForm('llm', <>
        <Typography.Paragraph type="secondary">{t('settings.llmSecretHint')}</Typography.Paragraph>
        <Form.Item name="llmProvider" label={label('llmProvider', t('settings.llmProvider'))}>
          <Select options={[
            { value: 'disabled', label: t('settings.llmDisabled') },
            { value: 'openai-responses', label: t('settings.llmOpenAiResponses') },
            { value: 'openai-chat', label: t('settings.llmOpenAiChat') },
            { value: 'anthropic', label: t('settings.llmAnthropic') },
          ]} />
        </Form.Item>
        <Form.Item name="llmBaseUrl" label={label('llmBaseUrl', t('settings.llmBaseUrl'))}>
          <Input placeholder="https://api.openai.com/v1" />
        </Form.Item>
        <div className="content-grid">
          <Form.Item name="llmModel" label={label('llmModel', t('settings.llmModel'))}>
            <Input placeholder="gpt-5-mini" />
          </Form.Item>
          <Form.Item name="llmTimeoutSeconds" label={label('llmTimeoutSeconds', t('settings.llmTimeout'))}>
            <InputNumber min={10} max={300} addonAfter="s" style={{ width: '100%' }} />
          </Form.Item>
        </div>
        <Form.Item
          name="llmApiKey"
          label={label('', t('settings.llmApiKey'))}
          extra={llmCredential.data?.configured
            ? t('settings.llmApiKeyConfigured', {
              source: llmCredential.data.source === 'database'
                ? t('settings.llmSourceDatabase')
                : llmCredential.data.source === 'environment'
                  ? t('settings.llmSourceEnvironment')
                  : t('settings.llmSourceNone'),
            })
            : t('settings.llmApiKeyEmpty')}
        >
          <Input.Password autoComplete="new-password" placeholder={t('settings.llmApiKeyPlaceholder')} />
        </Form.Item>
        <Typography.Paragraph type="secondary">{t('settings.llmUsageHint')}</Typography.Paragraph>
        {llmCredential.data?.configured && (
          <Button danger icon={<DeleteOutlined />} onClick={() => openPending({ kind: 'deleteKey' })}>
            {t('settings.deleteLlmKey')}
          </Button>
        )}
      </>),
    },
    {
      key: 'runtime',
      label: t('settings.groupRuntime'),
      children: <Descriptions column={1} size="small" items={[
        { key: 'environment', label: t('settings.runtimeEnvironment'), children: String(readOnly.environment ?? '—') },
        { key: 'container', label: t('settings.runtimeContainer'), children: readOnly.containerMode === true ? t('common.yes') : t('common.no') },
        { key: 'database', label: t('settings.runtimeDatabase'), children: String(readOnly.databasePath ?? '—') },
        { key: 'jwt', label: t('settings.secretJwt'), children: secrets.jwtConfigured === true ? t('settings.configured') : t('settings.notConfigured') },
        { key: 'bootstrap', label: t('settings.secretBootstrap'), children: secrets.bootstrapConfigured === true ? t('settings.configured') : t('settings.notConfigured') },
        { key: 'invite', label: t('settings.secretInvite'), children: secrets.inviteHmacConfigured === true ? t('settings.configured') : t('settings.notConfigured') },
        { key: 'publicShare', label: t('settings.secretPublicShare'), children: secrets.publicShareHmacConfigured === true ? t('settings.configured') : t('settings.notConfigured') },
      ]} />,
    },
  ];

  return <>{contextHolder}<PageHeader title={t('admin.settings')} />
    <AsyncContent
      loading={operational.loading || basic.loading}
      error={operational.error ?? basic.error}
      onRetry={() => { operational.reload(); basic.reload(); llmCredential.reload(); }}
    >
      {operational.data && basic.data && <Card className="surface">
        {operational.data.restartRequired && (
          <Alert
            type="warning"
            showIcon
            style={{ marginBottom: 16 }}
            message={t('settings.restartRequired', { keys: restartKeys })}
          />
        )}
        <Tabs activeKey={activeTab} onChange={(key) => setActiveTab(key as GroupKey)} destroyOnHidden={false} items={tabs} />
      </Card>}
    </AsyncContent>
    <Modal
      open={Boolean(pending)}
      title={t('admin.reauthenticate')}
      okText={t('common.save')}
      cancelText={t('common.cancel')}
      confirmLoading={saving}
      closable={!saving}
      maskClosable={!saving}
      keyboard={!saving}
      cancelButtonProps={{ disabled: saving }}
      onOk={() => void submit()}
      onCancel={() => { setPending(null); reauthForm.resetFields(); }}
    >
      {pending?.kind === 'deleteKey' && (
        <Alert type="warning" showIcon message={t('settings.deleteLlmKeyHint')} style={{ marginBottom: 16 }} />
      )}
      {!needsPassword && (
        <Alert
          type="success"
          showIcon
          style={{ marginBottom: 16 }}
          message={t('settings.elevationVerified', { minutes })}
          action={<Button type="link" size="small" onClick={() => setNeedsPassword(true)}>{t('settings.elevationReverify')}</Button>}
        />
      )}
      <Alert type="warning" showIcon message={t('admin.reauthenticateHint')} style={{ marginBottom: 16 }} />
      <Form form={reauthForm} layout="vertical">
        {needsPassword && (
          <Form.Item name="password" label={t('auth.password')} rules={[{ required: true }]}>
            <Input.Password autoComplete="current-password" />
          </Form.Item>
        )}
        <Form.Item name="reason" label={t('admin.reason')} rules={[{ required: true }, { min: 3 }, { max: 500 }]}>
          <Input.TextArea rows={3} maxLength={500} showCount />
        </Form.Item>
      </Form>
    </Modal>
  </>;
}
