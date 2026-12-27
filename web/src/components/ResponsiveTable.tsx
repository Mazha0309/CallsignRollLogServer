import { Card, Empty, List, Pagination, Space, Spin, Table } from 'antd';
import type { TableProps } from 'antd';
import type { ReactNode } from 'react';
import { useMobileLayout } from '../hooks/useMobileLayout';

type Column<T> = NonNullable<TableProps<T>['columns']>[number];

interface ResponsiveTableProps<T extends object> extends TableProps<T> {
  /** Overrides the first column as the mobile card heading. */
  mobileTitle?: (row: T, index: number) => ReactNode;
  /** Fully custom mobile card body. */
  mobileCard?: (row: T, index: number) => ReactNode;
  /** Columns omitted from the mobile detail list (key or dot-path). */
  mobileHiddenColumns?: string[];
  /** Overrides the action column content on mobile. */
  mobileActions?: (row: T, index: number) => ReactNode;
}

function isActionColumn<T>(column: Column<T>): boolean {
  const title = typeof column.title === 'string' ? column.title : '';
  return column.key === 'actions' || /操作|actions?/i.test(title);
}

function columnKey<T>(column: Column<T>, index: number): string {
  if (column.key != null) return String(column.key);
  if ('dataIndex' in column && column.dataIndex != null) {
    return Array.isArray(column.dataIndex)
      ? column.dataIndex.join('.')
      : String(column.dataIndex);
  }
  return String(index);
}

function columnValue<T extends object>(row: T, dataIndex: unknown): unknown {
  if (Array.isArray(dataIndex)) {
    return dataIndex.reduce<unknown>((value, key) => (
      value != null && typeof value === 'object'
        ? (value as Record<string, unknown>)[String(key)]
        : undefined
    ), row);
  }
  if (typeof dataIndex === 'string' || typeof dataIndex === 'number') {
    return (row as Record<string, unknown>)[String(dataIndex)];
  }
  return undefined;
}

function flattenColumns<T>(columns: TableProps<T>['columns'] | undefined): Column<T>[] {
  if (!columns) return [];
  const result: Column<T>[] = [];
  for (const column of columns) {
    if (!column || !('dataIndex' in column) && !('render' in column) && !column.title) continue;
    if ('children' in column && Array.isArray(column.children)) {
      result.push(...flattenColumns(column.children as TableProps<T>['columns']));
    } else {
      result.push(column as Column<T>);
    }
  }
  return result;
}

function renderColumn<T extends object>(column: Column<T>, row: T, index: number): ReactNode {
  const dataIndex = 'dataIndex' in column ? column.dataIndex : undefined;
  const value = columnValue(row, dataIndex);
  if ('render' in column && typeof column.render === 'function') {
    const rendered = column.render(value, row, index) as ReactNode | { children?: ReactNode };
    if (rendered != null && typeof rendered === 'object' && 'children' in rendered) {
      return (rendered as { children?: ReactNode }).children ?? null;
    }
    return rendered as ReactNode;
  }
  if (value == null || value === '') return '—';
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  return value as ReactNode;
}

function columnTitle<T>(column: Column<T>): ReactNode {
  if (typeof column.title === 'function') return null;
  return column.title as ReactNode;
}

function rowKeyFor<T extends object>(rowKey: TableProps<T>['rowKey'], row: T, index: number): string {
  if (typeof rowKey === 'function') return String(rowKey(row, index));
  if (typeof rowKey === 'string' || typeof rowKey === 'number') {
    return String((row as Record<string, unknown>)[String(rowKey)] ?? index);
  }
  return String(index);
}

/**
 * Desktop Ant Design table with a readable mobile card list.
 *
 * Tests and desktop layouts keep the exact table markup; narrow viewports get
 * cards instead of a 1000px horizontally scrolling table.
 */
export function ResponsiveTable<T extends object>(props: ResponsiveTableProps<T>) {
  const mobile = useMobileLayout();
  if (!mobile) return <Table<T> {...props} />;

  const {
    columns,
    dataSource,
    pagination,
    loading,
    rowKey,
    locale,
    mobileTitle,
    mobileCard,
    mobileHiddenColumns = [],
    mobileActions,
    onRow,
  } = props;
  const items = [...(dataSource ?? [])];
  const flatColumns = flattenColumns<T>(columns);
  const actionColumns = flatColumns.filter((column) => isActionColumn(column));
  const contentColumns = flatColumns.filter((column) => !isActionColumn(column));
  const visibleColumns = contentColumns.filter((column) => {
    const key = columnKey(column, 0);
    return !mobileHiddenColumns.includes(key);
  });
  const titleColumn = visibleColumns[0];
  const detailColumns = visibleColumns.slice(1);
  const hidden = new Set(mobileHiddenColumns);

  const pageSize = typeof pagination === 'object' && pagination !== null ? (pagination.pageSize ?? 10) : 10;
  const total = typeof pagination === 'object' && pagination !== null ? (pagination.total ?? items.length) : items.length;
  const current = typeof pagination === 'object' && pagination !== null ? (pagination.current ?? 1) : 1;
  const serverPaged = pagination !== false && items.length <= pageSize && total > items.length;
  const showPager = pagination !== false && total > pageSize;
  const paginationOnChange = typeof pagination === 'object' && pagination !== null ? pagination.onChange : undefined;

  const cardFor = (row: T, index: number) => {
    if (mobileCard) return mobileCard(row, index);
    const title = mobileTitle
      ? mobileTitle(row, index)
      : titleColumn ? renderColumn(titleColumn, row, index) : '—';
    const actionContent = mobileActions
      ? mobileActions(row, index)
      : actionColumns.length > 0
        ? actionColumns.map((column, actionIndex) => (
          <span key={`${columnKey(column, actionIndex)}-${index}`}>
            {renderColumn(column, row, index)}
          </span>
        ))
        : null;
    const rowHandlers = onRow?.(row, index);
    return (
      <Card
        className="mobile-record-card"
        size="small"
        onClick={rowHandlers?.onClick as (() => void) | undefined}
        style={rowHandlers?.onClick ? { cursor: 'pointer' } : undefined}
      >
        <Space orientation="vertical" size={10} style={{ width: '100%' }}>
          <div className="mobile-record-title">{title}</div>
          {detailColumns.length > 0 && (
            <div className="mobile-record-fields">
              {detailColumns.filter((column) => {
                const key = columnKey(column, 0);
                return !hidden.has(key);
              }).map((column, columnIndex) => {
                const content = renderColumn(column, row, index);
                if (content == null || content === '' || content === '—') return null;
                return (
                  <div className="mobile-record-field" key={`${columnKey(column, columnIndex)}-${index}`}>
                    <span className="mobile-record-label">{columnTitle(column)}</span>
                    <span className="mobile-record-value">{content}</span>
                  </div>
                );
              })}
            </div>
          )}
          {actionContent && <div className="mobile-record-actions">{actionContent}</div>}
        </Space>
      </Card>
    );
  };

  return (
    <Spin spinning={Boolean(loading)}>
      {items.length === 0 ? (
        <Empty description={(locale?.emptyText ?? '—') as ReactNode} style={{ padding: 24 }} />
      ) : (
        <List
          className="mobile-record-list"
          dataSource={items}
          {...(!serverPaged && showPager ? {
            pagination: {
              current,
              pageSize,
              total,
              showSizeChanger: false,
              onChange: (page: number, size: number) => {
                if (typeof paginationOnChange === 'function') paginationOnChange(page, size);
              },
            },
          } : {})}
          renderItem={(row, index) => (
            <List.Item key={rowKeyFor(rowKey, row, index)}>
              {cardFor(row, index)}
            </List.Item>
          )}
        />
      )}
      {serverPaged && showPager && (
        <div className="mobile-record-pagination">
          <Pagination
            current={current}
            pageSize={pageSize}
            total={total}
            showSizeChanger={false}
            onChange={(page, size) => {
              if (typeof paginationOnChange === 'function') paginationOnChange(page, size);
            }}
          />
        </div>
      )}
    </Spin>
  );
}
