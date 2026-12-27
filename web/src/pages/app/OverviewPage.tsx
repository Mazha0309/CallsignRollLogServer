import {
  ArrowRightOutlined,
  CloudOutlined,
  DatabaseOutlined,
  EyeOutlined,
  GlobalOutlined,
  LinkOutlined,
  ShareAltOutlined,
} from '@ant-design/icons';
import { Button, Card, List, Statistic, Typography } from 'antd';
import { useNavigate } from 'react-router-dom';
import type { KeyboardEvent } from 'react';
import { useAuth } from '../../AuthContext';
import { accountApi, archiveApi } from '../../api';
import { AsyncContent } from '../../components/AsyncContent';
import { PageHeader } from '../../components/PageHeader';
import { SessionRoleTag, SessionSourceTag, SessionStatusTag } from '../../components/SessionBadges';
import { useAsync } from '../../hooks/useAsync';
import { useI18n } from '../../useI18n';
import type { AccountSessionSummary } from '../../types';

function openRoute(row: AccountSessionSummary) {
  return `/app/sessions/${row.source}/${encodeURIComponent(row.sessionId)}`;
}

export default function OverviewPage() {
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const state = useAsync(async () => {
    const [catalog, archives] = await Promise.all([
      accountApi.allSessionCatalog(),
      archiveApi.list({ page: 1, pageSize: 1 }),
    ]);
    const collaboration = catalog.filter((row) => row.source === 'collaboration');
    const personal = catalog.filter((row) => row.source === 'personal');
    const merged = [...catalog].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return {
      collaborationCount: collaboration.length,
      personalCount: personal.length,
      activeCount: collaboration.filter((row) => row.status === 'active').length,
      archiveCount: archives.total,
      recent: merged.slice(0, 6),
    };
  }, [user?.id]);

  const quickActions = [
    { key: 'sharing', icon: <ShareAltOutlined />, title: t('overview.manageSharing'), to: '/app/friends' },
    { key: 'public', icon: <GlobalOutlined />, title: t('nav.publicArchives'), to: '/app/public-archives' },
    { key: 'cloud', icon: <CloudOutlined />, title: t('overview.personalCloud'), to: '/app/personal-cloud' },
  ];

  const openFromKeyboard = (event: KeyboardEvent<HTMLDivElement>, path: string) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    navigate(path);
  };

  return (
    <>
      <PageHeader title={t('overview.welcome', { name: user?.username ?? '' })} description={t('overview.description')} actions={<Button type="primary" icon={<LinkOutlined />} onClick={() => navigate('/connect')}>{t('overview.connectClient')}</Button>} />
      <AsyncContent loading={state.loading} error={state.error} onRetry={state.reload}>
        {state.data && <>
          <div className="stat-grid">
            <Card className="surface overview-stat-card" hoverable role="link" tabIndex={0} aria-label={t('overview.sessionCount')} onKeyDown={(event) => openFromKeyboard(event, '/app/sessions?tab=collaboration')} onClick={() => navigate('/app/sessions?tab=collaboration')}>
              <Statistic title={t('overview.sessionCount')} value={state.data.collaborationCount} prefix={<DatabaseOutlined />} />
            </Card>
            <Card className="surface overview-stat-card" hoverable role="link" tabIndex={0} aria-label={t('overview.personalCount')} onKeyDown={(event) => openFromKeyboard(event, '/app/sessions?tab=personal')} onClick={() => navigate('/app/sessions?tab=personal')}>
              <Statistic title={t('overview.personalCount')} value={state.data.personalCount} prefix={<CloudOutlined />} />
            </Card>
            <Card className="surface overview-stat-card" hoverable role="link" tabIndex={0} aria-label={t('overview.activeCollaborations')} onKeyDown={(event) => openFromKeyboard(event, '/app/sessions?tab=collaboration')} onClick={() => navigate('/app/sessions?tab=collaboration')}>
              <Statistic title={t('overview.activeCollaborations')} value={state.data.activeCount} prefix={<ShareAltOutlined />} />
            </Card>
            <Card className="surface overview-stat-card" hoverable role="link" tabIndex={0} aria-label={t('overview.publicCount')} onKeyDown={(event) => openFromKeyboard(event, '/app/public-archives')} onClick={() => navigate('/app/public-archives')}>
              <Statistic title={t('overview.publicCount')} value={state.data.archiveCount} prefix={<GlobalOutlined />} />
            </Card>
          </div>

          <div className="overview-quick-links" role="group" aria-label={t('overview.quickActions')}>
            {quickActions.map((action) => <Button key={action.key} icon={action.icon} onClick={() => navigate(action.to)}>{action.title}</Button>)}
          </div>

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
                      description={<>{t('sessions.logCount', { count: item.logCount })} · {new Date(item.updatedAt).toLocaleString(locale)}</>}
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
