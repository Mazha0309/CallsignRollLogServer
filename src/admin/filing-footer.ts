import { AppError } from '../errors/app-error';

export interface FilingFooterItem {
  text: string;
  href: string;
}

const MAX_HTML_BYTES = 256 * 1024;
const MAX_ITEMS = 10;
const MAX_TEXT_LENGTH = 200;
const MAX_HREF_LENGTH = 2048;
const FILING_TEXT = /(ICP\s*备|公网安备|公安备案|备案号)/i;
const ANCHOR = /<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;

function decodeEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, code: string) =>
      String.fromCodePoint(Number(code)),
    )
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) =>
      String.fromCodePoint(Number.parseInt(code, 16)),
    );
}

function visibleText(value: string): string {
  return decodeEntities(value.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extracts filing anchors from the HTML exported by the filing provider.
 * Only the visible text and an absolute HTTP(S) link are kept; the uploaded
 * markup itself is never rendered.
 */
export function parseFilingFooterHtml(html: string): FilingFooterItem[] {
  if (typeof html !== 'string' || Buffer.byteLength(html, 'utf8') > MAX_HTML_BYTES) {
    throw new AppError(
      422,
      'FILING_FOOTER_TOO_LARGE',
      'The filing footer HTML is too large',
    );
  }
  const items: FilingFooterItem[] = [];
  for (const match of html.matchAll(ANCHOR)) {
    const href = decodeEntities(match[1]).trim();
    const text = visibleText(match[2]);
    if (!text || !FILING_TEXT.test(text)) continue;
    if (
      href.length > MAX_HREF_LENGTH ||
      !/^https?:\/\//i.test(href)
    ) {
      continue;
    }
    const item = {
      text: text.slice(0, MAX_TEXT_LENGTH),
      href,
    };
    if (!items.some((existing) => existing.text === item.text && existing.href === item.href)) {
      items.push(item);
    }
    if (items.length >= MAX_ITEMS) break;
  }
  if (items.length === 0) {
    throw new AppError(
      422,
      'FILING_FOOTER_NOT_FOUND',
      'No ICP or public security filing link was found in the HTML',
    );
  }
  return items;
}

export function parseStoredFilingFooter(raw: string | null): FilingFooterItem[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is FilingFooterItem =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as FilingFooterItem).text === 'string' &&
          typeof (item as FilingFooterItem).href === 'string' &&
          /^https?:\/\//i.test((item as FilingFooterItem).href),
      )
      .slice(0, MAX_ITEMS);
  } catch {
    return [];
  }
}
