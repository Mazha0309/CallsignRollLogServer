import { useEffect, useState } from 'react';
import { getServerInfo, type FilingFooterItem } from './api';

export interface ServerFooter {
  officialSiteUrl: string;
  filingFooter: FilingFooterItem[];
}

/**
 * Reads the administrator-configured official site link and filing footer once
 * per page load. Failures leave both empty, so the footers degrade quietly.
 */
export function useServerFooter(): ServerFooter {
  const [footer, setFooter] = useState<ServerFooter>({
    officialSiteUrl: '',
    filingFooter: [],
  });

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    getServerInfo(controller.signal).then(
      (info) => {
        if (!cancelled) {
          setFooter({
            officialSiteUrl: info.officialSiteUrl,
            filingFooter: info.filingFooter,
          });
        }
      },
      () => {
        if (!cancelled) setFooter({ officialSiteUrl: '', filingFooter: [] });
      },
    );
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, []);

  return footer;
}
