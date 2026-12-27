// @vitest-environment jsdom
// @vitest-environment-options { "url": "https://example.test/BR5AI" }
import assert from 'node:assert/strict';
import { test, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act, createElement } from 'react';
vi.mock('../src/link.ts', () => ({
  consumePublicLink: () => { throw new Error('Archive routes must not consume LiveShare links'); },
}));

import App, { ArchiveApp } from '../src/App.tsx';

const directory = {
  id: 'list-1',
  title: 'BR5AI activity archive',
  sessions: [{
    id: 'archive-1', title: 'June net', closedAt: '2026-06-01T12:00:00.000Z', sourceStatus: 'closed', snapshotAt: '2026-06-01T12:00:00.000Z', displayOrder: 0, logCount: 2,
  }],
};

const detail = {
  session: directory.sessions[0],
  logs: [
    { ordinal: 1, time: '2026-06-01T10:00:00.000Z', controller: 'BA1AA', callsign: 'EARLY', rstSent: null, rstRcvd: null, qth: null, device: null, power: null, antenna: null, height: null, remarks: null },
    { ordinal: 8, time: '2026-06-01T12:00:00.000Z', controller: 'BA1BB', callsign: 'LATEST', rstSent: null, rstRcvd: null, qth: null, device: null, power: null, antenna: null, height: null, remarks: null },
  ],
};

async function renderArchive(route: Parameters<typeof ArchiveApp>[0]['route'], response: unknown) {
  return renderComponent(createElement(ArchiveApp, { route }), response);
}

async function renderApp(pathname: string, response: unknown) {
  window.history.replaceState(null, '', pathname);
  return renderComponent(createElement(App), response);
}

async function renderComponent(component: ReturnType<typeof createElement>, response: unknown) {
  document.body.innerHTML = '<div id="root"></div>';
  const calls: string[] = [];
  let webSocketCalls = 0;
  const originalFetch = globalThis.fetch;
  const originalWebSocket = globalThis.WebSocket;
  globalThis.fetch = async (input) => {
    calls.push(String(input));
    return new Response(JSON.stringify({ data: response }), { status: 200 });
  };
  globalThis.WebSocket = class { constructor() { webSocketCalls += 1; } } as never;
  const root = createRoot(document.getElementById('root')!);
  await act(async () => { root.render(component); });
  await act(async () => { await Promise.resolve(); });

  return {
    calls,
    get webSocketCalls() { return webSocketCalls; },
    html: () => document.body.innerHTML,
    cleanup: async () => {
      await act(async () => { root.unmount(); });
      globalThis.fetch = originalFetch;
      globalThis.WebSocket = originalWebSocket;
    },
  };
}

test('ArchiveApp renders an alias directory through only the anonymous archive API', async () => {
  const view = await renderArchive({ kind: 'list', alias: 'BR5AI' }, directory);
  try {
    assert.match(view.html(), /BR5AI activity archive/);
    assert.match(view.html(), /June net/);
    assert.match(view.html(), /2026/);
    assert.match(view.html(), /2 archived records/);
    assert.match(view.html(), /href="\/BR5AI\/session\/archive-1"/);
    assert.deepEqual(view.calls, ['/api/v1/server-info', '/api/v1/public/archive-aliases/BR5AI']);
    assert.equal(view.webSocketCalls, 0);
    assert.ok(view.calls.every((url) => !/exchange|snapshot|ticket/i.test(url)));
  } finally {
    await view.cleanup();
  }
});

test('archive directory summarizes, searches, and sorts completed sessions', async () => {
  const response = {
    ...directory,
    sessions: [
      ...directory.sessions,
      { id: 'archive-2', title: 'May net', closedAt: '2026-05-01T12:00:00.000Z', sourceStatus: 'closed', snapshotAt: '2026-05-01T12:00:00.000Z', displayOrder: 1, logCount: 5 },
    ],
  };
  const view = await renderArchive({ kind: 'list', alias: 'BR5AI' }, response);
  try {
    const html = view.html();
    assert.match(html, /Archived sessions/);
    assert.match(html, />7</);
    assert.ok(html.indexOf('June net') < html.indexOf('May net'));

    const sort = document.querySelector('select[aria-label="Session order"]') as HTMLSelectElement;
    await act(async () => {
      sort.value = 'asc';
      sort.dispatchEvent(new Event('change', { bubbles: true }));
    });
    assert.ok(view.html().indexOf('May net') < view.html().indexOf('June net'));

    const search = document.querySelector('input[type="search"]') as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(search, 'May');
      search.dispatchEvent(new Event('input', { bubbles: true }));
    });
    assert.match(view.html(), /May net/);
    assert.doesNotMatch(view.html(), /June net/);
  } finally {
    await view.cleanup();
  }
});

test('ArchiveApp renders alias detail newest-first with stable ordinals and anonymous footer', async () => {
  const view = await renderArchive({ kind: 'session', alias: 'BR5AI', archiveSessionId: 'archive-1' }, detail);
  try {
    const html = view.html();
    assert.match(html, /href="\/BR5AI"/);
    assert.match(html, /June net/);
    assert.match(html, /2 archived records/);
    assert.match(html, /2026/);
    assert.match(html, /Oldest first/);
    assert.ok(html.indexOf('EARLY') < html.indexOf('LATEST'));
    const sort = document.querySelector('select[aria-label="Record order"]') as HTMLSelectElement;
    await act(async () => {
      sort.value = 'desc';
      sort.dispatchEvent(new Event('change', { bubbles: true }));
    });
    assert.ok(view.html().indexOf('LATEST') < view.html().indexOf('EARLY'));
    assert.match(html, /#8/);
    assert.match(html, /archive-snapshot-note/);
    assert.match(html, /archive-record-grid/);
    assert.match(html, /anonymous access/i);
    assert.deepEqual(view.calls, ['/api/v1/server-info', '/api/v1/public/archive-aliases/BR5AI/sessions/archive-1']);
    assert.equal(view.webSocketCalls, 0);
    assert.ok(view.calls.every((url) => !/exchange|snapshot|ticket/i.test(url)));
  } finally {
    await view.cleanup();
  }
});

test('default App renders an internal archive directory without LiveShare capability calls', async () => {
  const view = await renderApp('/live/list/list-1', directory);
  try {
    const html = view.html();
    assert.match(html, /BR5AI activity archive/);
    assert.match(html, /June net/);
    assert.match(html, /href="\/live\/list\/list-1\/session\/archive-1"/);
    assert.deepEqual(view.calls, ['/api/v1/server-info', '/api/v1/public/archive-lists/list-1']);
    assert.equal(view.webSocketCalls, 0);
    assert.ok(view.calls.every((url) => !/exchange|snapshot|ticket/i.test(url)));
  } finally {
    await view.cleanup();
  }
});

test('default App renders an internal archive detail without LiveShare capability calls', async () => {
  const view = await renderApp('/live/list/list-1/session/archive-1', detail);
  try {
    const html = view.html();
    assert.match(html, /href="\/live\/list\/list-1"/);
    assert.match(html, /June net/);
    assert.match(html, /2 archived records/);
    assert.match(html, /Oldest first/);
    assert.ok(html.indexOf('EARLY') < html.indexOf('LATEST'));
    assert.match(html, /#8/);
    assert.deepEqual(view.calls, ['/api/v1/server-info', '/api/v1/public/archive-lists/list-1/sessions/archive-1']);
    assert.equal(view.webSocketCalls, 0);
    assert.ok(view.calls.every((url) => !/exchange|snapshot|ticket/i.test(url)));
  } finally {
    await view.cleanup();
  }
});

test('default App ignores a valid LiveShare token on an archive path', async () => {
  const token = 'secret-value-at-least-32-characters';
  const view = await renderApp(`/live/list/list-1#token=${token}`, directory);
  try {
    assert.match(view.html(), /BR5AI activity archive/);
    assert.equal(window.location.hash, `#token=${token}`);
    assert.deepEqual(view.calls, ['/api/v1/server-info', '/api/v1/public/archive-lists/list-1']);
    assert.equal(view.webSocketCalls, 0);
    assert.ok(view.calls.every((url) => !/exchange|snapshot|ticket/i.test(url)));
  } finally {
    await view.cleanup();
  }
});
