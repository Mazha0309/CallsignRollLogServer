import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ResponsiveTable } from './ResponsiveTable';

interface Row {
  id: string;
  name: string;
  status: string;
}

const rows: Row[] = [
  { id: 'a', name: 'Alpha', status: 'Active' },
  { id: 'b', name: 'Beta', status: 'Closed' },
];

const columns = [
  { title: 'Name', dataIndex: 'name' },
  { title: 'Status', dataIndex: 'status' },
  {
    title: 'Actions',
    key: 'actions',
    render: (_: unknown, row: Row) => <button type="button">Edit {row.name}</button>,
  },
];

const originalMatchMedia = window.matchMedia;

function forceMobile() {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({
      matches: query.includes('max-width: 767px'),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

describe('ResponsiveTable', () => {
  afterEach(() => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: originalMatchMedia,
    });
    cleanup();
  });

  it('renders cards with fields and actions on narrow screens', () => {
    forceMobile();
    render(<ResponsiveTable<Row> rowKey="id" dataSource={rows} columns={columns} pagination={false} />);

    expect(document.querySelector('table')).toBeNull();
    expect(screen.getByText('Alpha')).not.toBeNull();
    expect(screen.getByText('Active')).not.toBeNull();
    expect(screen.getByText('Beta')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Edit Alpha' })).not.toBeNull();
    expect(screen.getAllByRole('button')).toHaveLength(2);
  });

  it('keeps the desktop table when the viewport is wide', () => {
    render(<ResponsiveTable<Row> rowKey="id" dataSource={rows} columns={columns} pagination={false} />);

    expect(document.querySelector('table')).not.toBeNull();
    expect(screen.getByText('Alpha')).not.toBeNull();
  });
});
