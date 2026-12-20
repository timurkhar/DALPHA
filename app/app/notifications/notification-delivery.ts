export const NOTIFICATION_ENABLED_KEY = "dalpha:public-browser-notifications";
export const NOTIFICATION_PREFERENCE_EVENT = "dalpha:notification-preference-changed";

/**
 * Cursor and unread count of the retired public event log. Their meaning does
 * not carry over to personal notifications, so they are cleared once.
 */
const LEGACY_NOTIFICATION_KEYS = [
  "dalpha:public-notification-cursor",
  "dalpha:public-notification-unread",
] as const;

export function clearLegacyNotificationState(): void {
  try {
    for (const key of LEGACY_NOTIFICATION_KEYS) window.localStorage.removeItem(key);
  } catch {
    // Storage can be unavailable (private mode); nothing to clear then.
  }
}

export function announceNotificationPreference(): void {
  window.dispatchEvent(new Event(NOTIFICATION_PREFERENCE_EVENT));
}

export function safeNotificationHref(value: unknown): string {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//")
    ? value
    : "/notifications";
}

/**
 * Read state of personal notifications, kept in this browser only: the
 * newest `occurredAt` the participant has seen, and the newest one already
 * announced as a browser alert.
 */
const PARTICIPANT_SEEN_KEY = "dalpha:participant-notifications-seen";
const PARTICIPANT_ALERTED_KEY = "dalpha:participant-notifications-alerted";
export const PARTICIPANT_SEEN_EVENT = "dalpha:participant-notifications-seen";

function readTime(key: string): number | null {
  try {
    const value = Date.parse(window.localStorage.getItem(key) ?? "");
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

function writeTime(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage can be unavailable (private mode); the state then lasts one page.
  }
}

export function readNotificationsSeen(): number | null {
  return readTime(PARTICIPANT_SEEN_KEY);
}

/** Marks everything up to `occurredAt` as seen and tells the header bell. */
export function markNotificationsSeen(occurredAt: string): void {
  const next = Date.parse(occurredAt);
  const current = readNotificationsSeen();
  if (!Number.isFinite(next) || (current !== null && current >= next)) return;
  writeTime(PARTICIPANT_SEEN_KEY, occurredAt);
  window.dispatchEvent(new Event(PARTICIPANT_SEEN_EVENT));
}

export function readNotificationsAlerted(): number | null {
  return readTime(PARTICIPANT_ALERTED_KEY);
}

export function markNotificationsAlerted(occurredAt: string): void {
  writeTime(PARTICIPANT_ALERTED_KEY, occurredAt);
}
