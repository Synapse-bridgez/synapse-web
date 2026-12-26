import { useEffect, useRef } from "react";

export type Politeness = "polite" | "assertive";

export interface Announcement {
  id: string;
  message: string;
  politeness: Politeness;
  timestamp: number;
}

type AnnouncementListener = (announcement: Announcement) => void;

const listeners: Set<AnnouncementListener> = new Set();
let pendingBatch: string[] = [];
let batchTimeout: NodeJS.Timeout | null = null;
const BATCH_DEBOUNCE_MS = 250;

/**
 * Dispatches an immediate or batched announcement to all active live regions.
 */
export function announce(
  message: string,
  politeness: Politeness = "polite",
  options: { immediate?: boolean } = {}
): void {
  if (!message || typeof message !== "string") return;

  if (politeness === "assertive" || options.immediate) {
    const announcement: Announcement = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      message,
      politeness,
      timestamp: Date.now(),
    };
    listeners.forEach((listener) => listener(announcement));
    return;
  }

  // Batch polite announcements to avoid flooding screen readers
  pendingBatch.push(message);

  if (batchTimeout) {
    clearTimeout(batchTimeout);
  }

  batchTimeout = setTimeout(() => {
    if (pendingBatch.length === 0) return;

    let batchedMessage: string;
    if (pendingBatch.length === 1) {
      batchedMessage = pendingBatch[0]!;
    } else {
      batchedMessage = `${pendingBatch.length} updates: ${pendingBatch.join("; ")}`;
    }

    const announcement: Announcement = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      message: batchedMessage,
      politeness: "polite",
      timestamp: Date.now(),
    };

    pendingBatch = [];
    batchTimeout = null;
    listeners.forEach((listener) => listener(announcement));
  }, BATCH_DEBOUNCE_MS);
}

/**
 * Subscribes to live announcements. Returns an unsubscribe cleanup function.
 */
export function subscribeAnnouncements(listener: AnnouncementListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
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

/** How long a message stays in the region before a waiting one replaces it. */
export const ANNOUNCEMENT_HOLD_MS = 150;
/** How long the region stays empty between two messages. */
export const ANNOUNCEMENT_GAP_MS = 50;
/** How long the last message stays before it is cleared as stale. */
export const ANNOUNCEMENT_CLEAR_MS = 5000;

export interface AnnouncementQueue {
  push: (message: string) => void;
  /** Cancels pending writes. The queue must not be used afterwards. */
  dispose: () => void;
}

/**
 * Feeds one live region through `write`, one message at a time.
 *
 * Screen readers only hear the final text when a region changes twice in one
 * tick, and hear nothing when it is set to the text it already holds. So each
 * message is held briefly, the region is emptied, and only then is the next one
 * written. The last message is cleared after {@link ANNOUNCEMENT_CLEAR_MS} so
 * stale text is not re-read on navigation.
 */
export function createAnnouncementQueue(write: (text: string) => void): AnnouncementQueue {
  const waiting: string[] = [];
  let state: "empty" | "holding" | "showing" | "clearing" = "empty";
  let timer: ReturnType<typeof setTimeout> | undefined;

  const showNext = () => {
    const message = waiting.shift();
    if (message === undefined) {
      state = "empty";
      return;
    }
    write(message);
    state = "holding";
    timer = setTimeout(() => {
      if (waiting.length > 0) {
        clear();
        return;
      }
      state = "showing";
      timer = setTimeout(clear, ANNOUNCEMENT_CLEAR_MS - ANNOUNCEMENT_HOLD_MS);
    }, ANNOUNCEMENT_HOLD_MS);
  };

  const clear = () => {
    clearTimeout(timer);
    write("");
    state = "clearing";
    timer = setTimeout(showNext, ANNOUNCEMENT_GAP_MS);
  };

  return {
    push(message) {
      waiting.push(message);
      if (state === "empty") showNext();
      else if (state === "showing") clear();
    },
    dispose() {
      clearTimeout(timer);
      waiting.length = 0;
    },
  };
}
