"use client";
import {
  createContext,
  useContext,
  useReducer,
  useCallback,
  useEffect,
  useMemo,
  type ReactNode,
} from "react";
import { useSorobanEvents } from "@/lib/soroban/SorobanProvider";
import { STATUS_META } from "@/lib/constants";
import type { TxStatus } from "@/lib/types";

export interface AppNotification {
  id: string;
  message: string;
  type: "registered" | "status_change";
  txId?: string;
  fromStatus?: string;
  toStatus?: string;
  timestamp: number;
  read: boolean;
}

const MAX_NOTIFICATIONS = 50;
const MAX_DISMISSED_IDS = 200;
const STORAGE_KEY = "synapse-notifications";
const DISMISSED_STORAGE_KEY = `${STORAGE_KEY}-dismissed`;

function persistNotifications(notifications: AppNotification[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(notifications));
  } catch (error) {
    // Storage write failed (quota exceeded, private mode, etc.).
    // The in-memory store is NOT cleared — notifications remain visible for the session.
    console.warn(
      `Failed to persist notifications to ${STORAGE_KEY}:`,
      error instanceof Error ? error.message : String(error),
    );
  }
}

function persistDismissedIds(ids: string[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(
      DISMISSED_STORAGE_KEY,
      JSON.stringify(ids.slice(-MAX_DISMISSED_IDS)),
    );
  } catch {
    // Storage write failed (quota exceeded, private mode, etc.).
    // Dismissals still apply for the current session.
  }
}

function loadDismissedIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(DISMISSED_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((id): id is string => typeof id === "string" && id.length > 0)
      .slice(-MAX_DISMISSED_IDS);
  } catch {
    return [];
  }
}

function loadPersistedNotifications(): AppNotification[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const dismissed = new Set(loadDismissedIds());
    return (parsed as AppNotification[]).filter(
      (n) => !n || typeof n.id !== "string" || n.id.length === 0 || !dismissed.has(n.id),
    );
  } catch {
    return [];
  }
}

interface State {
  notifications: AppNotification[];
  seenEventIds: Set<string>;
  dismissedIds: string[];
}

type Action =
  | { type: "ADD"; notification: AppNotification; eventId: string }
  | { type: "MARK_ALL_READ" }
  | { type: "DISMISS"; id: string }
  | { type: "CLEAR_ALL" };

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "ADD": {
      if (state.seenEventIds.has(action.eventId)) return state;
      const seen = new Set<string>(state.seenEventIds);
      seen.add(action.eventId);
      const id = action.notification.id;
      if (id && state.dismissedIds.includes(id)) {
        return { ...state, seenEventIds: seen };
      }
      const next = [action.notification, ...state.notifications].slice(0, MAX_NOTIFICATIONS);
      return { notifications: next, seenEventIds: seen };
    }
    case "MARK_ALL_READ":
      return {
        ...state,
        notifications: state.notifications.map((n) => ({ ...n, read: true })),
      };
    case "DISMISS": {
      const dismissedIds = action.id
        ? [...state.dismissedIds.filter((id) => id !== action.id), action.id].slice(
            -MAX_DISMISSED_IDS,
          )
        : state.dismissedIds;
      return {
        ...state,
        notifications: state.notifications.filter((n) => n.id !== action.id),
        dismissedIds,
      };
    }
    case "CLEAR_ALL":
      return { ...state, notifications: [] };
>>>> End of search/replace block

<<<<<<< SEARCH
  const [state, dispatch] = useReducer(reducer, {
    notifications: loadPersistedNotifications(),
    seenEventIds: new Set<string>(),
  });

  // Persist to storage after every change, but never lose the in-memory state
  // when the write throws (quota exceeded, private mode, etc.).
  useEffect(() => {
    persistNotifications(state.notifications);
  }, [state.notifications]);
=======
  const [state, dispatch] = useReducer(reducer, {
    notifications: loadPersistedNotifications(),
    seenEventIds: new Set<string>(),
    dismissedIds: loadDismissedIds(),
  });

  // Persist to storage after every change, but never lose the in-memory state
  // when the write throws (quota exceeded, private mode, etc.).
  useEffect(() => {
    persistNotifications(state.notifications);
  }, [state.notifications]);

  useEffect(() => {
    persistDismissedIds(state.dismissedIds);
  }, [state.dismissedIds]);
    default:
      return state;
  }
}

interface NotificationContextValue {
  notifications: AppNotification[];
  unreadCount: number;
  markAllRead: () => void;
  dismiss: (id: string) => void;
  clearAll: () => void;
}

const NotificationContext = createContext<NotificationContextValue>({
  notifications: [],
  unreadCount: 0,
  markAllRead: () => {},
  dismiss: () => {},
  clearAll: () => {},
});

export function useNotifications() {
  return useContext(NotificationContext);
}

/**
 * Typed selector hook for the notification store.
 *
 * Reads the full context value and returns only the slice produced by
 * `selector`, so consumers can subscribe to just what they need instead of
 * the whole store. The selector should be a pure function of the context
 * value; it is invoked on every render of the calling component.
 *
 * @example
 * const unreadCount = useNotificationSelector((s) => s.unreadCount);
 * const notifications = useNotificationSelector((s) => s.notifications);
 */
export function useNotificationSelector<T>(
  selector: (state: NotificationContextValue) => T,
): T {
  const state = useContext(NotificationContext);
  return selector(state);
}

function statusLabel(status?: string): string {
  if (!status) return status ?? "";
  const up = status.toUpperCase() as TxStatus;
  return STATUS_META[up]?.label ?? status;
}

export function NotificationProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, {
    notifications: loadPersistedNotifications(),
    seenEventIds: new Set<string>(),
  });

  // Persist to storage after every change, but never lose the in-memory state
  // when the write throws (quota exceeded, private mode, etc.).
  useEffect(() => {
    persistNotifications(state.notifications);
  }, [state.notifications]);

  const events = useSorobanEvents();

  useEffect(() => {
    for (const event of events) {
      let notification: AppNotification | null = null;

      if (event.type === "TransactionRegistered" && event.txId) {
        notification = {
          id: event.id,
          message: `Transaction registered: ${event.txId.slice(0, 8)}…`,
          type: "registered",
          txId: event.txId,
          timestamp: event.timestamp,
          read: false,
        };
      } else if (event.type === "StatusChanged" && event.txId) {
        const from = statusLabel(event.fromStatus);
        const to = statusLabel(event.toStatus);
        notification = {
          id: event.id,
          message: `TX ${event.txId.slice(0, 8)}… ${from ? `${from} → ` : ""}${to}`,
          type: "status_change",
          txId: event.txId,
          fromStatus: event.fromStatus,
          toStatus: event.toStatus,
          timestamp: event.timestamp,
          read: false,
        };
      }

      if (notification) {
        dispatch({ type: "ADD", notification, eventId: event.id });
      }
    }
  }, [events]);

  const markAllRead = useCallback(() => dispatch({ type: "MARK_ALL_READ" }), []);
  const dismiss = useCallback((id: string) => dispatch({ type: "DISMISS", id }), []);
  const clearAll = useCallback(() => dispatch({ type: "CLEAR_ALL" }), []);

  const notifications = useMemo(() => state.notifications, [state.notifications]);
  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications],
  );

  const value = useMemo<NotificationContextValue>(
    () => ({ notifications, unreadCount, markAllRead, dismiss, clearAll }),
    [notifications, unreadCount, markAllRead, dismiss, clearAll],
  );

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
}
