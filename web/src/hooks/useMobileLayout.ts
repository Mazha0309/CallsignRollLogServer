import { useEffect, useState } from 'react';

const MOBILE_QUERY = '(max-width: 767px)';

function matchesMobile(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia(MOBILE_QUERY).matches;
}

/** True below Ant Design's tablet breakpoint; safe in jsdom and SSR. */
export function useMobileLayout(): boolean {
  const [mobile, setMobile] = useState(matchesMobile);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const media = window.matchMedia(MOBILE_QUERY);
    const update = () => setMobile(media.matches);
    update();
    media.addEventListener?.('change', update);
    return () => media.removeEventListener?.('change', update);
  }, []);

  return mobile;
}
