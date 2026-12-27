import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PageHeader } from './PageHeader';
import { PortalPageContext } from './PortalPageContext';

describe('PageHeader', () => {
  it('shows page context and a return action above the title', () => {
    render(
      <PageHeader
        context="成员工作区 / 会话"
        back={<a href="/app/sessions">返回会话</a>}
        title="周五晚间点名"
        description="查看本场点名记录"
      />,
    );

    expect(screen.getByText('成员工作区 / 会话')).not.toBeNull();
    expect(screen.getByRole('link', { name: '返回会话' }).getAttribute('href')).toBe('/app/sessions');
    expect(screen.getByRole('heading', { name: '周五晚间点名' })).not.toBeNull();
  });

  it('uses the shell context when the page does not supply a local context', () => {
    render(
      <PortalPageContext.Provider value="管理控制台 / 账户管理 / 用户">
        <PageHeader title="用户管理" />
      </PortalPageContext.Provider>,
    );

    expect(screen.getByText('管理控制台 / 账户管理 / 用户')).not.toBeNull();
  });
});
