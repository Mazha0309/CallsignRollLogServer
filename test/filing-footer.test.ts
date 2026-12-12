import assert from 'node:assert/strict';
import test from 'node:test';
import {
  parseFilingFooterHtml,
  parseStoredFilingFooter,
} from '../src/admin/filing-footer';

test('extracts ICP and public security filing anchors', () => {
  const html = `
    <div>
      <a href="https://beian.miit.gov.cn/" target="_blank">浙ICP备12345678号-1</a>
      <a href='https://www.beian.gov.cn/portal/registerSystemInfo?recordcode=3301'>浙公网安备 33010002000123号</a>
      <a href="https://example.com">其他链接</a>
    </div>`;
  assert.deepEqual(parseFilingFooterHtml(html), [
    { text: '浙ICP备12345678号-1', href: 'https://beian.miit.gov.cn/' },
    {
      text: '浙公网安备 33010002000123号',
      href: 'https://www.beian.gov.cn/portal/registerSystemInfo?recordcode=3301',
    },
  ]);
});

test('rejects HTML without a filing link and unsafe hrefs', () => {
  assert.throws(
    () => parseFilingFooterHtml('<a href="https://example.com">官网</a>'),
    /No ICP or public security filing link/,
  );
  assert.throws(
    () =>
      parseFilingFooterHtml(
        '<a href="javascript:alert(1)">ICP备123号</a>',
      ),
    /No ICP or public security filing link/,
  );
});

test('stored JSON is defensive', () => {
  assert.deepEqual(parseStoredFilingFooter(null), []);
  assert.deepEqual(parseStoredFilingFooter('not json'), []);
  assert.deepEqual(
    parseStoredFilingFooter(
      JSON.stringify([{ text: 'ICP备1号', href: 'https://x.example/' }]),
    ),
    [{ text: 'ICP备1号', href: 'https://x.example/' }],
  );
});
