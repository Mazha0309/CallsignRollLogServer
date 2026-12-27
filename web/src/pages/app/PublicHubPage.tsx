import { LinkOutlined } from '@ant-design/icons';
import { Alert, Button, Card, Empty, List, Space, Tabs } from 'antd';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { sessionsApi } from '../../api';
import { AsyncContent } from '../../components/AsyncContent';
import { PageHeader } from '../../components/PageHeader';
import { SessionStatusTag } from '../../components/SessionBadges';
import { useAsync } from '../../hooks/useAsync';
import { useI18n } from '../../useI18n';
import PublicArchiveListsPage from './PublicArchiveListsPage';

function LiveSharingPanel() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const state = useAsync(sessionsApi.list, []);
  const owned = (state.data ?? []).filter((session) => session.role === 'owner');
  return <>
    <Alert type="info" showIcon message={t('publicHub.liveHint')} style={{ marginBottom: 16 }} />
    <AsyncContent loading={state.loading} error={state.error} empty={!state.loading && owned.length === 0} onRetry={state.reload}>
      {owned.length > 0 ? (
        <Card className="surface table-card">
          <List
            className="public-live-list"
            dataSource={owned}
            locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('publicHub.noLive')} /> }}
            renderItem={(session) => (
              <List.Item
                actions={[
                  <Button key="manage" type="primary" icon={<LinkOutlined />} onClick={() => navigate(`/app/sessions/collaboration/${encodeURIComponent(session.sessionId)}?tab=shares`)}>
                    {t('publicHub.manageLive')}
                  </Button>,
                ]}
              >
                <List.Item.Meta
                  title={<Space wrap><span>{session.title}</span><SessionStatusTag status={session.status} /></Space>}
                  description={new Date(session.updatedAt).toLocaleString()}
                />
              </List.Item>
            )}
          />
        </Card>
      ) : <Alert type="info" showIcon message={t('publicHub.noLive')} />}
    </AsyncContent>
  </>;
}

export default function PublicHubPage() {
  const { t } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') === 'live' ? 'live' : 'archives';
  const changeTab = (next: string) => {
    setSearchParams((previous) => {
      const params = new URLSearchParams(previous);
      if (next === 'live') params.set('tab', 'live');
      else params.delete('tab');
      return params;
    }, { replace: true });
  };
  return <>
    <PageHeader title={t('publicHub.title')} description={t('publicHub.description')} />
    <Card className="surface public-hub-card" styles={{ body: { paddingTop: 8 } }}>
      <Tabs
        activeKey={activeTab}
        onChange={changeTab}
        items={[
          {
            key: 'archives',
            label: t('publicHub.tabArchives'),
            children: <PublicArchiveListsPage embedded />,
          },
          {
            key: 'live',
            label: t('publicHub.tabLive'),
            children: <LiveSharingPanel />,
          },
        ]}
      />
    </Card>
  </>;
}
