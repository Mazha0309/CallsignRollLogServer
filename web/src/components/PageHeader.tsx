import { Typography } from 'antd';
import { useContext } from 'react';
import type { ReactNode } from 'react';
import { PortalPageContext } from './PortalPageContext';

export function PageHeader({
  title,
  description,
  actions,
  context,
  back,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  context?: ReactNode;
  back?: ReactNode;
}) {
  const portalContext = useContext(PortalPageContext);
  const pageContext = context === undefined ? portalContext : context;
  return (
    <div className="page-header">
      <div className="page-header-main">
        {(pageContext || back) && <div className="page-header-context">
          {back && <span className="page-header-back">{back}</span>}
          {pageContext && <span>{pageContext}</span>}
        </div>}
        <Typography.Title level={1}>{title}</Typography.Title>
        {description && <div className="page-header-description">{description}</div>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}
