import { useEffect, useRef } from 'react';

/**
 * Announce a message to assistive technologies via the shared live region.
 *
 * The message is dispatched through a custom event that `LiveRegion` listens
 * for, so any component can trigger an announcement without owning the region.
 */
export function announce(message: string): void {
  if (typeof window === 'undefined' || !message) return;
  window.dispatchEvent(
    new CustomEvent('a11y:announce', { detail: { message } })
  );
}

/**
 * Returns a debounced version of `announce` so rapid state changes (e.g.
 * typing in a filter input) only produce a single announcement once the
 * value settles.
 */
export function useDebouncedAnnounce(delay = 400) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  return (message: string) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      announce(message);
      timer.current = null;
    }, delay);
  };
}
