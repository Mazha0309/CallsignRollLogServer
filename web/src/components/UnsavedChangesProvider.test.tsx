import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { PreferencesProvider } from '../PreferencesContext';
import { UnsavedChangesProvider, useUnsavedChanges } from './UnsavedChangesProvider';

afterEach(cleanup);

function Harness({ dirty, onResult }: { dirty: { current: boolean }; onResult: (left: boolean) => void }) {
  const { setGuard, requestLeave } = useUnsavedChanges();
  useEffect(() => {
    setGuard(() => dirty.current);
    return () => setGuard(null);
  }, [setGuard, dirty]);
  return <button onClick={() => void requestLeave().then(onResult)}>leave</button>;
}

const mount = (dirty: { current: boolean }, onResult: (left: boolean) => void) => render(
  <PreferencesProvider>
    <UnsavedChangesProvider>
      <Harness dirty={dirty} onResult={onResult} />
    </UnsavedChangesProvider>
  </PreferencesProvider>,
);

it('leaves immediately when nothing is dirty', async () => {
  const user = userEvent.setup();
  const result = vi.fn();
  localStorage.setItem('olt.web.locale', 'zh-CN');
  mount({ current: false }, result);
  await user.click(screen.getByRole('button', { name: 'leave' }));
  await waitFor(() => expect(result).toHaveBeenCalledWith(true));
  expect(screen.queryByText('有未保存的修改')).toBeNull();
});

it('asks before leaving a dirty page and honours both answers', async () => {
  const user = userEvent.setup();
  const result = vi.fn();
  localStorage.setItem('olt.web.locale', 'zh-CN');
  mount({ current: true }, result);

  await user.click(screen.getByRole('button', { name: 'leave' }));
  expect(await screen.findByText('有未保存的修改')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: '留在本页' }));
  await waitFor(() => expect(result).toHaveBeenLastCalledWith(false));

  await user.click(screen.getByRole('button', { name: 'leave' }));
  await user.click(await screen.findByRole('button', { name: '放弃修改并离开' }));
  await waitFor(() => expect(result).toHaveBeenLastCalledWith(true));
});
