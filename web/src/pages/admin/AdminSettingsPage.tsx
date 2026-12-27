import { CopyOutlined, DeleteOutlined, SaveOutlined } from '@ant-design/icons';
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Descriptions,
  Form,
  Input,
  InputNumber,
  List,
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
import { adminApi, type AdminSettingsUpdate, type RegistrationInvite } from '../../api';
import { AdminReauthModal, type AdminReauthInput } from '../../components/AdminReauthModal';
import { AsyncContent } from '../../components/AsyncContent';
import { PageHeader } from '../../components/PageHeader';
import { useUnsavedChanges } from '../../components/UnsavedChangesProvider';
import { useAsync } from '../../hooks/useAsync';
import type { TranslationKey } from '../../i18n';
import { useI18n } from '../../useI18n';

type GroupKey = 'connect' | 'security' | 'limits' | 'llm';

interface RegistrationForm {
  registrationEnabled: boolean;
  registrationInviteRequired: boolean;
  registrationFixedInviteCode: string;
  clearFixedInviteCode: boolean;
}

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

type Pending =
  | { kind: 'operational'; group: GroupKey; values: OperationalForm }
  | { kind: 'registration'; values: RegistrationForm }
  | { kind: 'generateInvite' }
  | { kind: 'revokeInvite'; id: string }
  | { kind: 'saveFilingFooter'; html: string }
  | { kind: 'clearFilingFooter' }
  | { kind: 'deleteKey' };

const INVITE_STATUS_KEYS: Record<RegistrationInvite['status'], TranslationKey> = {
  unused: 'settings.inviteStatusUnused',
  used: 'settings.inviteStatusUsed',
  revoked: 'settings.inviteStatusRevoked',
};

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
  const { t, locale } = useI18n();
  const basic = useAsync(adminApi.settings, []);
  const operational = useAsync(adminApi.operationalSettings, []);
  const llmCredential = useAsync(adminApi.llmCredential, []);
  const invites = useAsync(adminApi.registrationInvites, []);
  const [messageApi, contextHolder] = message.useMessage();
  const { setGuard } = useUnsavedChanges();

  const [connectForm] = Form.useForm<OperationalForm>();
  const [securityForm] = Form.useForm<OperationalForm>();
  const [limitsForm] = Form.useForm<OperationalForm>();
  const [llmForm] = Form.useForm<OperationalForm>();
  const [registrationForm] = Form.useForm<RegistrationForm>();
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
  const [generatedInviteCode, setGeneratedInviteCode] = useState<string | null>(null);
  const [filingHtml, setFilingHtml] = useState('');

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
    setPending(next);
  };

  const applyGroupValues = (group: GroupKey, values: Record<string, unknown>) => {
    const next: Record<string, unknown> = {};
    for (const key of GROUP_FIELDS[group]) next[key] = values[key];
    if (group === 'llm') next.llmApiKey = '';
    forms[group].setFieldsValue(next as unknown as Partial<OperationalForm>);
  };

  const submit = async ({ reason }: AdminReauthInput) => {
    if (!pending) return;
    if (pending.kind === 'registration') {
      const values = pending.values;
      const updates: AdminSettingsUpdate = {
        registrationEnabled: values.registrationEnabled,
        registrationInviteRequired: values.registrationInviteRequired,
      };
      if (values.clearFixedInviteCode) {
        updates.registrationFixedInviteCode = null;
      } else if (values.registrationFixedInviteCode.trim()) {
        updates.registrationFixedInviteCode = values.registrationFixedInviteCode.trim();
      }
      const result = await adminApi.updateSettings(updates, reason);
      basic.setData(result);
      registrationForm.setFieldsValue({
        ...values,
        registrationFixedInviteCode: '',
        clearFixedInviteCode: false,
      });
      setRegistrationDirty(false);
    } else if (pending.kind === 'generateInvite') {
      const result = await adminApi.generateRegistrationInvite(reason);
      setGeneratedInviteCode(result.code);
      invites.reload();
    } else if (pending.kind === 'revokeInvite') {
      await adminApi.revokeRegistrationInvite(pending.id, reason);
      invites.reload();
    } else if (pending.kind === 'saveFilingFooter') {
      const result = await adminApi.saveFilingFooter(pending.html, reason);
      basic.setData((previous) => previous
        ? { ...previous, filingFooter: result.filingFooter }
        : previous);
      setFilingHtml('');
    } else if (pending.kind === 'clearFilingFooter') {
      const result = await adminApi.clearFilingFooter(reason);
      basic.setData((previous) => previous
        ? { ...previous, filingFooter: result.filingFooter }
        : previous);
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
  };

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
      <Button className="settings-save-button" type="primary" htmlType="submit" icon={<SaveOutlined />}>{t('common.save')}</Button>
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
          <Form
            form={registrationForm}
            layout="vertical"
            initialValues={{
              registrationEnabled: basic.data?.registrationEnabled ?? true,
              registrationInviteRequired: basic.data?.registrationInviteRequired ?? false,
              registrationFixedInviteCode: '',
              clearFixedInviteCode: false,
            }}
            onValuesChange={() => setRegistrationDirty(true)}
            onFinish={(values) => openPending({ kind: 'registration', values })}
          >
            <Form.Item name="registrationEnabled" label={t('settings.registration')} valuePropName="checked"><Switch /></Form.Item>
            <Typography.Paragraph type="secondary">{t('settings.registrationHint')}</Typography.Paragraph>
            <Form.Item name="registrationInviteRequired" label={t('settings.inviteRequired')} valuePropName="checked">
              <Switch />
            </Form.Item>
            <Typography.Paragraph type="secondary">{t('settings.inviteRequiredHint')}</Typography.Paragraph>
            <Form.Item
              name="registrationFixedInviteCode"
              label={t('settings.fixedInviteCode')}
              extra={basic.data?.registrationFixedInviteConfigured
                ? t('settings.fixedInviteCodeConfigured')
                : t('settings.fixedInviteCodeHint')}
            >
              <Input.Password autoComplete="new-password" placeholder={t('settings.fixedInviteCodePlaceholder')} />
            </Form.Item>
            {basic.data?.registrationFixedInviteConfigured && (
              <Form.Item name="clearFixedInviteCode" valuePropName="checked">
                <Checkbox>{t('settings.clearFixedInviteCode')}</Checkbox>
              </Form.Item>
            )}
            <Button type="primary" htmlType="submit" icon={<SaveOutlined />}>{t('common.save')}</Button>
          </Form>
        </Card>
        <Card size="small" title={t('settings.oneTimeInvites')} style={{ marginBottom: 16 }}>
          <Typography.Paragraph type="secondary">{t('settings.oneTimeInvitesHint')}</Typography.Paragraph>
          <Button onClick={() => openPending({ kind: 'generateInvite' })} style={{ marginBottom: 12 }}>
            {t('settings.generateInvite')}
          </Button>
          <AsyncContent
            loading={invites.loading}
            error={invites.error}
            onRetry={invites.reload}
            empty={!invites.loading && !(invites.data?.items.length)}
          >
            <List
              size="small"
              dataSource={invites.data?.items ?? []}
              renderItem={(item) => (
                <List.Item
                  actions={item.status === 'unused' ? [
                    <Button key={`revoke-${item.id}`} type="link" danger onClick={() => openPending({ kind: 'revokeInvite', id: item.id })}>
                      {t('settings.revokeInvite')}
                    </Button>,
                  ] : undefined}
                >
                  <Space direction="vertical" size={0}>
                    <Tag color={item.status === 'unused' ? 'green' : item.status === 'used' ? 'blue' : 'default'}>
                      {t(INVITE_STATUS_KEYS[item.status])}
                    </Tag>
                    <Typography.Text type="secondary">{new Date(item.createdAt).toLocaleString(locale)}</Typography.Text>
                    {item.usedByUsername && (
                      <Typography.Text type="secondary">{t('settings.inviteUsedBy', { username: item.usedByUsername })}</Typography.Text>
                    )}
                  </Space>
                </List.Item>
              )}
            />
          </AsyncContent>
        </Card>
        <Card size="small" title={t('settings.filingFooter')} style={{ marginBottom: 16 }}>
          <Typography.Paragraph type="secondary">{t('settings.filingFooterHint')}</Typography.Paragraph>
          {basic.data?.filingFooter?.length ? (
            <Space direction="vertical" size={2} style={{ marginBottom: 12 }}>
              {basic.data.filingFooter.map((item) => (
                <a key={`${item.text}-${item.href}`} href={item.href} target="_blank" rel="noreferrer">{item.text}</a>
              ))}
            </Space>
          ) : (
            <Typography.Paragraph type="secondary">{t('settings.filingFooterEmpty')}</Typography.Paragraph>
          )}
          <Typography.Text strong>{t('settings.filingFooterCode')}</Typography.Text>
          <Input.TextArea
            key="filing-footer-code-input"
            rows={4}
            value={filingHtml}
            onChange={(event) => setFilingHtml(event.target.value)}
            placeholder={t('settings.filingFooterCodePlaceholder')}
            spellCheck={false}
            style={{ marginTop: 8, fontFamily: 'monospace' }}
          />
          <Typography.Paragraph type="secondary" style={{ marginTop: 8 }}>
            {t('settings.filingFooterCodeHint')}
          </Typography.Paragraph>
          <Space style={{ marginTop: 4 }}>
            <Button
              disabled={!filingHtml.trim()}
              onClick={() => openPending({ kind: 'saveFilingFooter', html: filingHtml })}
            >
              {t('settings.saveFilingFooter')}
            </Button>
            {basic.data?.filingFooter?.length ? (
              <Button danger onClick={() => openPending({ kind: 'clearFilingFooter' })}>
                {t('settings.clearFilingFooter')}
              </Button>
            ) : null}
          </Space>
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

  return <>{contextHolder}<PageHeader title={t('admin.settings')} description={t('admin.settingsDescription')} />
    <AsyncContent
      loading={operational.loading || basic.loading}
      error={operational.error ?? basic.error}
      onRetry={() => { operational.reload(); basic.reload(); llmCredential.reload(); }}
    >
      {operational.data && basic.data && <Card className="surface">
        {anyDirty && <Alert type="warning" showIcon message={t('settings.dirtyHint')} style={{ marginBottom: 16 }} />}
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
      open={generatedInviteCode !== null}
      title={t('settings.inviteGenerated')}
      onCancel={() => setGeneratedInviteCode(null)}
      footer={<Button type="primary" onClick={() => setGeneratedInviteCode(null)}>{t('common.close')}</Button>}
    >
      <Alert type="warning" showIcon message={t('settings.inviteGeneratedHint')} style={{ marginBottom: 16 }} />
      <Input
        readOnly
        value={generatedInviteCode ?? ''}
        addonAfter={
          <Button
            type="text"
            icon={<CopyOutlined />}
            onClick={() => {
              void navigator.clipboard.writeText(generatedInviteCode ?? '');
              messageApi.success(t('common.copied'));
            }}
          >
            {t('common.copy')}
          </Button>
        }
      />
    </Modal>
    <AdminReauthModal
      open={Boolean(pending)}
      title={t('admin.reauthenticate')}
      okText={pending?.kind === 'generateInvite'
        ? t('settings.generateInvite')
        : pending?.kind === 'revokeInvite'
          ? t('settings.revokeInvite')
          : pending?.kind === 'saveFilingFooter'
            ? t('settings.saveFilingFooter')
            : pending?.kind === 'clearFilingFooter'
              ? t('settings.clearFilingFooter')
              : t('common.save')}
      onCancel={() => setPending(null)}
      onSubmit={submit}
    >
      {pending?.kind === 'generateInvite' && (
        <Alert type="info" showIcon message={t('settings.oneTimeInvitesHint')} style={{ marginBottom: 16 }} />
      )}
      {pending?.kind === 'revokeInvite' && (
        <Alert type="warning" showIcon message={t('settings.revokeInviteHint')} style={{ marginBottom: 16 }} />
      )}
      {pending?.kind === 'saveFilingFooter' && (
        <Alert type="info" showIcon message={t('settings.filingFooterHint')} style={{ marginBottom: 16 }} />
      )}
      {pending?.kind === 'clearFilingFooter' && (
        <Alert type="warning" showIcon message={t('settings.clearFilingFooterHint')} style={{ marginBottom: 16 }} />
      )}
      {pending?.kind === 'deleteKey' && (
        <Alert type="warning" showIcon message={t('settings.deleteLlmKeyHint')} style={{ marginBottom: 16 }} />
      )}
    </AdminReauthModal>
  </>;
}
