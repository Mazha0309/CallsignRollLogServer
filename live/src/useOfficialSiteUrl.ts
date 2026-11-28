import { useEffect, useState } from 'react';
import { getServerInfo } from './api';

/**
 * Reads the administrator-configured official site URL once per page load.
 *
 * The footer appears on the Live Share page and on the public archive pages, so
 * this must not depend on the live share state machine. Any failure yields an
 * empty string, which hides the official link and keeps the repository link.
 */
export function useOfficialSiteUrl(): string {
  const [url, setUrl] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    getServerInfo(controller.signal).then(
      (info) => { if (!cancelled) setUrl(info.officialSiteUrl); },
      () => { if (!cancelled) setUrl(''); },
    );
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, []);

  return url;
}
