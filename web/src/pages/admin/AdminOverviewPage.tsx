import { DatabaseOutlined, SafetyCertificateOutlined, TeamOutlined, UserOutlined } from '@ant-design/icons';
import { Button, Card, Descriptions, Progress, Statistic } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { adminApi } from '../../api';
import { AsyncContent } from '../../components/AsyncContent';
import { PageHeader } from '../../components/PageHeader';
import { useAsync } from '../../hooks/useAsync';
import { useI18n } from '../../useI18n';
import type { KeyboardEvent } from 'react';

export default function AdminOverviewPage() {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const state = useAsync(adminApi.overview, []);
  const data = state.data;
  const sessions = data?.counts.sessions;
  const openFromKeyboard = (event: KeyboardEvent<HTMLDivElement>, path: string) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    navigate(path);
  };
  return <><PageHeader title={t('admin.overview')} description={t('admin.overviewDescription')} actions={<Button icon={<ReloadOutlined />} onClick={state.reload}>{t('common.refresh')}</Button>} />
    <AsyncContent loading={state.loading} error={state.error} onRetry={state.reload}>
      {data && <>
        <div className="stat-grid">
          <Card className="surface overview-stat-card" hoverable role="link" tabIndex={0} aria-label={t('admin.users')} onKeyDown={(event) => openFromKeyboard(event, '/admin/users')} onClick={() => navigate('/admin/users')}><Statistic title={t('admin.users')} value={data.counts.users.total} prefix={<UserOutlined />} /></Card>
          <Card className="surface overview-stat-card" hoverable role="link" tabIndex={0} aria-label={t('admin.admins')} onKeyDown={(event) => openFromKeyboard(event, '/admin/users')} onClick={() => navigate('/admin/users')}><Statistic title={t('admin.admins')} value={data.counts.users.admins} prefix={<SafetyCertificateOutlined />} /></Card>
          <Card className="surface overview-stat-card" hoverable role="link" tabIndex={0} aria-label={t('admin.sessions')} onKeyDown={(event) => openFromKeyboard(event, '/admin/sessions')} onClick={() => navigate('/admin/sessions')}><Statistic title={t('admin.sessions')} value={sessions?.total} prefix={<DatabaseOutlined />} /></Card>
          <Card className="surface overview-stat-card" hoverable role="link" tabIndex={0} aria-label={t('session.active')} onKeyDown={(event) => openFromKeyboard(event, '/admin/sessions')} onClick={() => navigate('/admin/sessions')}><Statistic title={t('session.active')} value={sessions?.active} prefix={<TeamOutlined />} /></Card>
        </div>
        <div className="overview-quick-links" role="group" aria-label={t('overview.quickActions')}>
          <Button onClick={() => navigate('/admin/users')}>{t('nav.users')}</Button>
          <Button onClick={() => navigate('/admin/sessions')}>{t('nav.allSessions')}</Button>
          <Button onClick={() => navigate('/admin/operations')}>{t('nav.operations')}</Button>
          <Button onClick={() => navigate('/admin/settings')}>{t('nav.settings')}</Button>
        </div>
        <div className="content-grid">
          <Card className="surface" title={t('admin.instance')}><Descriptions column={1} size="small" items={[
            { key: 'id', label: 'ID', children: data.serverInstanceId },
            { key: 'generated', label: t('common.time'), children: new Date(data.generatedAt).toLocaleString(locale) },
            { key: 'register', label: t('settings.registration'), children: data.registrationEnabled ? t('common.yes') : t('common.no') },
          ]} /></Card>
          <Card className="surface" title={t('admin.sessions')}>
            <Progress percent={sessions?.total ? Math.round((sessions.active / sessions.total) * 100) : 0} format={() => `${sessions?.active ?? 0} ${t('session.active')}`} />
            <Descriptions column={{ xs: 1, sm: 2 }} size="small" style={{ marginTop: 18 }} items={[
              { key: 'initializing', label: t('session.initializing'), children: sessions?.initializing },
              { key: 'closed', label: t('session.closed'), children: sessions?.closed },
              { key: 'deleted', label: t('session.deleted'), children: sessions?.deleted },
              { key: 'total', label: t('admin.sessions'), children: sessions?.total },
            ]} />
          </Card>
        </div>
      </>}
    </AsyncContent>
  </>;
}
