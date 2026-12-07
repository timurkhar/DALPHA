"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { BellIcon } from "@phosphor-icons/react";

import { notificationCopy } from "@/app/notifications/notification-copy";
import {
  clearLegacyNotificationState,
  markNotificationsAlerted,
  NOTIFICATION_ENABLED_KEY,
  PARTICIPANT_SEEN_EVENT,
  readNotificationsAlerted,
  readNotificationsSeen,
} from "@/app/notifications/notification-delivery";
import { parseParticipantNotifications, type ParticipantNotification } from "@/lib/participant-contract";

import styles from "./public-notification-client.module.css";

const POLL_INTERVAL_MS = 60_000;
const MAX_ALERTS = 3;

/**
 * Header bell for personal notifications. It asks the private
 * `/api/participant/notifications` route; without a signed-in participant the
 * route answers 401 and the bell stops asking. The count is what this browser
 * has not seen yet. With browser alerts enabled, new items are announced while
 * a DALPHA tab is open.
 */
export function PublicNotificationClient({ active }: { active: boolean }) {
  const [unread, setUnread] = useState(0);
  const latest = useRef<ParticipantNotification[]>([]);

  const recount = useCallback(() => {
    const seen = readNotificationsSeen();
    setUnread(latest.current.filter((item) => seen === null || Date.parse(item.occurredAt) > seen).length);
  }, []);

  useEffect(() => {
    clearLegacyNotificationState();
    let stopped = false;
    let controller: AbortController | null = null;

    async function poll() {
      if (stopped) return;
      controller?.abort();
      controller = new AbortController();
      try {
        const response = await fetch("/api/participant/notifications", { cache: "no-store", signal: controller.signal });
        if (response.status === 401 || response.status === 403) {
          stopped = true;
          latest.current = [];
          recount();
          return;
        }
        if (!response.ok) return;
        const payload = await response.json() as { items?: unknown };
        const items = parseParticipantNotifications({ contract: "participant_notifications_v1", items: payload.items }) ?? [];
        latest.current = items;
        recount();
        await announce(items);
      } catch {
        // Delivery is additive. A failed poll must not affect the current page.
      }
    }

    void poll();
    const interval = window.setInterval(() => void poll(), POLL_INTERVAL_MS);
    window.addEventListener(PARTICIPANT_SEEN_EVENT, recount);
    window.addEventListener("storage", recount);
    return () => {
      stopped = true;
      controller?.abort();
      window.clearInterval(interval);
      window.removeEventListener(PARTICIPANT_SEEN_EVENT, recount);
      window.removeEventListener("storage", recount);
    };
  }, [recount]);

  return (
    <Link
      aria-label={unread ? `Open notifications, ${unread} unread` : "Open notifications"}
      className={`notification-bell ${styles.bell}`}
      href="/notifications"
      prefetch={false}
      title={unread ? `${unread} unread notifications` : "Notifications"}
    >
      <BellIcon size={15} weight={active || unread ? "duotone" : "light"} />
      {unread ? <span className={styles.badge}>{unread > 9 ? "9+" : unread}</span> : null}
    </Link>
  );
}

/** Browser alerts for items newer than the last announced one; the first run only records where it starts. */
async function announce(items: ParticipantNotification[]): Promise<void> {
  const newest = items[0];
  if (!newest) return;
  let enabled = false;
  try {
    enabled = window.localStorage.getItem(NOTIFICATION_ENABLED_KEY) === "1";
  } catch {
    enabled = false;
  }
  const alerted = readNotificationsAlerted();
  markNotificationsAlerted(newest.occurredAt);
  if (!enabled || alerted === null) return;
  if (!("Notification" in window) || !("serviceWorker" in navigator) || Notification.permission !== "granted") return;
  const fresh = items.filter((item) => Date.parse(item.occurredAt) > alerted).slice(0, MAX_ALERTS);
  if (!fresh.length) return;
  const registration = await navigator.serviceWorker.register("/dalpha-notifications-sw.js", { scope: "/" });
  for (const item of fresh) {
    const copy = notificationCopy(item);
    await registration.showNotification(copy.title, {
      body: copy.body,
      data: { href: "/notifications" },
      icon: "/icon.svg",
      tag: `dalpha-participant-${item.id}`,
    });
  }
}
