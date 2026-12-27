import {
  ArrowRightOutlined,
  CloudOutlined,
  DatabaseOutlined,
  EyeOutlined,
  GlobalOutlined,
  LinkOutlined,
  ShareAltOutlined,
} from '@ant-design/icons';
import { Button, Card, List, Space, Statistic, Typography } from 'antd';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../AuthContext';
import { accountApi, archiveApi } from '../../api';
import { AsyncContent } from '../../components/AsyncContent';
import { PageHeader } from '../../components/PageHeader';
import { SessionRoleTag, SessionSourceTag, SessionStatusTag } from '../../components/SessionBadges';
import { useAsync } from '../../hooks/useAsync';
import { useI18n } from '../../useI18n';
import type { AccountSessionSummary } from '../../types';

function openRoute(row: AccountSessionSummary) {
  return row.source === 'shared'
    ? `/app/sessions/shared/${row.sharedSource ?? 'collaboration'}/${encodeURIComponent(row.sessionId)}?grantId=${encodeURIComponent(row.grantId ?? '')}`
    : `/app/sessions/${row.source}/${encodeURIComponent(row.sessionId)}`;
}

export default function OverviewPage() {
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const state = useAsync(async () => {
    const [catalog, shared, archives] = await Promise.all([
      accountApi.allSessionCatalog(),
      accountApi.sharedSessions(),
      archiveApi.list({ page: 1, pageSize: 1 }),
    ]);
    const sharedItems: AccountSessionSummary[] = shared.items.map((row) => ({
      source: 'shared',
      sessionId: row.sessionId,
      title: row.title,
      status: row.status as AccountSessionSummary['status'],
      role: row.canEditLogs ? 'editor' : 'viewer',
      ownerUserId: row.grantorUserId,
      ownerUsername: row.grantorUsername,
      logCount: row.logCount,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      closedAt: row.closedAt,
      deletedAt: row.deletedAt,
      snapshotRevision: null,
      sharedSource: row.source,
      grantId: row.grantId,
    }));
    const collaboration = catalog.filter((row) => row.source === 'collaboration');
    const personal = catalog.filter((row) => row.source === 'personal');
    const merged = [...new Map([...catalog, ...sharedItems].map((row) => [
      row.source === 'shared'
        ? `shared:${row.sharedSource}:${row.ownerUserId}:${row.sessionId}:${row.grantId ?? ''}`
        : `${row.source}:${row.ownerUserId}:${row.sessionId}`,
      row,
    ])).values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return {
      collaborationCount: collaboration.length,
      personalCount: personal.length,
      sharedCount: sharedItems.length,
      archiveCount: archives.total,
      recent: merged.slice(0, 6),
    };
  }, [user?.id]);

  const quickActions = [
    { key: 'connect', icon: <LinkOutlined />, title: t('overview.connectClient'), hint: t('overview.connectHint'), to: '/connect', primary: true },
    { key: 'sharing', icon: <ShareAltOutlined />, title: t('overview.manageSharing'), hint: t('overview.manageSharingHint'), to: '/app/friends' },
    { key: 'public', icon: <GlobalOutlined />, title: t('nav.publicArchives'), hint: t('publicHub.description'), to: '/app/public-archives' },
    { key: 'cloud', icon: <CloudOutlined />, title: t('overview.personalCloud'), hint: t('overview.personalCloudHint'), to: '/app/personal-cloud' },
  ];

  return (
    <>
      <PageHeader title={t('overview.welcome', { name: user?.username ?? '' })} description={t('overview.description')} />
      <AsyncContent loading={state.loading} error={state.error} onRetry={state.reload}>
        {state.data && <>
          <div className="stat-grid">
            <Card className="surface overview-stat-card" hoverable onClick={() => navigate('/app/sessions?tab=collaboration')}>
              <Statistic title={t('overview.sessionCount')} value={state.data.collaborationCount} prefix={<DatabaseOutlined />} />
            </Card>
            <Card className="surface overview-stat-card" hoverable onClick={() => navigate('/app/sessions?tab=personal')}>
              <Statistic title={t('overview.personalCount')} value={state.data.personalCount} prefix={<CloudOutlined />} />
            </Card>
            <Card className="surface overview-stat-card" hoverable onClick={() => navigate('/app/sessions?tab=shared')}>
              <Statistic title={t('overview.sharedCount')} value={state.data.sharedCount} prefix={<ShareAltOutlined />} />
            </Card>
            <Card className="surface overview-stat-card" hoverable onClick={() => navigate('/app/public-archives')}>
              <Statistic title={t('overview.publicCount')} value={state.data.archiveCount} prefix={<GlobalOutlined />} />
            </Card>
          </div>

          <Card className="surface" title={t('overview.quickActions')} style={{ marginBottom: 16 }}>
            <div className="stat-grid">
              {quickActions.map((action) => (
                <Card key={action.key} size="small" className="surface overview-action-card" onClick={() => navigate(action.to)}>
                  <Space orientation="vertical" size={8} style={{ width: '100%' }}>
                    <Typography.Text strong>{action.icon} {action.title}</Typography.Text>
                    <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>{action.hint}</Typography.Paragraph>
                    <Button type={action.primary ? 'primary' : 'default'} size="small" icon={<ArrowRightOutlined />} onClick={(event) => { event.stopPropagation(); navigate(action.to); }}>
                      {action.title}
                    </Button>
                  </Space>
                </Card>
              ))}
            </div>
          </Card>

          <Card
            className="surface"
            title={t('overview.recent')}
            extra={<Button type="link" onClick={() => navigate('/app/sessions')}>{t('nav.sessions')} <ArrowRightOutlined /></Button>}
          >
            {state.data.recent.length === 0 ? (
              <div className="empty-state">
                <Typography.Paragraph type="secondary">{t('sessions.emptyAll')}</Typography.Paragraph>
                <Button type="primary" icon={<LinkOutlined />} onClick={() => navigate('/connect')}>{t('sessions.connectClient')}</Button>
              </div>
            ) : (
              <List
                dataSource={state.data.recent}
                renderItem={(item) => (
                  <List.Item actions={[<Button key="open" type="text" icon={<EyeOutlined />} onClick={() => navigate(openRoute(item))}>{t('sessions.open')}</Button>]}>
                    <List.Item.Meta
                      title={<span className="session-title-row">{item.title}<SessionSourceTag source={item.source} /><SessionStatusTag status={item.status} />{item.role && <SessionRoleTag role={item.role} />}</span>}
                      description={<>{item.source === 'shared' ? `${t('sharing.grantor')}: ${item.ownerUsername} · ` : ''}{t('sessions.logCount', { count: item.logCount })} · {new Date(item.updatedAt).toLocaleString(locale)}</>}
                    />
                  </List.Item>
                )}
              />
            )}
          </Card>
        </>}
      </AsyncContent>
    </>
  );
}
