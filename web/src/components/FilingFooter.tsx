import { useEffect, useState } from 'react';
import { serverApi } from '../api';
import type { FilingFooterItem } from '../types';

/** Public filing footer fetched from the server; nothing renders when unset. */
export function FilingFooter() {
  const [items, setItems] = useState<FilingFooterItem[]>([]);

  useEffect(() => {
    let active = true;
    serverApi.info().then(
      (info) => {
        if (active) setItems(info.filingFooter ?? []);
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, []);

  if (!items.length) return null;
  return (
    <div className="filing-footer">
      {items.map((item) => (
        <a
          key={`${item.text}-${item.href}`}
          href={item.href}
          target="_blank"
          rel="noreferrer"
        >
          {item.text}
        </a>
      ))}
    </div>
  );
}
