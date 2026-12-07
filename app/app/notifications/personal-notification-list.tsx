"use client";

import { useEffect, useState } from "react";

import { NotificationProceduralMark } from "@/components/procedural-mark";
import { useBrowserTimeZone } from "@/lib/browser-time";
import type { ParticipantNotification } from "@/lib/participant-contract";

import { notificationCopy } from "./notification-copy";
import { markNotificationsSeen, readNotificationsSeen } from "./notification-delivery";
import styles from "./notifications.module.css";

/**
 * The participant's own notifications grouped by day. Items newer than the
 * last visit are marked new; opening the page marks everything as seen, which
 * also clears the header bell.
 */
export function PersonalNotificationList({ items }: { items: ParticipantNotification[] }) {
  const timeZone = useBrowserTimeZone();
  // undefined until the browser has read its own state, so the server render never guesses.
  const [seenBefore, setSeenBefore] = useState<number | null | undefined>(undefined);

  useEffect(() => {
    setSeenBefore(readNotificationsSeen());
    if (items[0]) markNotificationsSeen(items[0].occurredAt);
  }, [items]);

  return (
    <div className={styles.personalList}>
      {groupByDay(items, timeZone).map((group) => (
        <section aria-label={group.label} className={styles.personalGroup} key={group.key}>
          <header><span>{group.label}</span></header>
          <ol>
            {group.items.map((item) => {
              const copy = notificationCopy(item);
              const fresh = seenBefore !== undefined && (seenBefore === null || Date.parse(item.occurredAt) > seenBefore);
              return (
                <li className={styles.personalItem} data-new={fresh ? "true" : undefined} key={item.id}>
                  <span aria-hidden="true" className={styles.personalMark}><NotificationProceduralMark kind={copy.mark} /></span>
                  <div className={styles.personalCopy}>
                    <strong>{copy.title}{fresh ? <small className={styles.newTag}>New</small> : null}</strong>
                    <p>{copy.body}</p>
                    {item.postUrl || item.txSignature ? (
                      <div className={styles.personalLinks}>
                        {item.postUrl ? <a className="link-pill" href={item.postUrl} rel="noopener noreferrer" target="_blank">View post</a> : null}
                        {item.txSignature ? (
                          <a className="link-pill" href={`https://solscan.io/tx/${item.txSignature}`} rel="noopener noreferrer" target="_blank">View transaction</a>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                  <time className={styles.personalTime} dateTime={item.occurredAt}>{clockTime(item.occurredAt, timeZone)}</time>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}

function groupByDay(items: ParticipantNotification[], timeZone: string) {
  const dayKey = (value: Date) => new Intl.DateTimeFormat("en-CA", { day: "2-digit", month: "2-digit", timeZone, year: "numeric" }).format(value);
  const today = dayKey(new Date());
  const yesterday = dayKey(new Date(Date.now() - 86_400_000));
  const groups: Array<{ items: ParticipantNotification[]; key: string; label: string }> = [];
  for (const item of items) {
    const date = new Date(item.occurredAt);
    const key = Number.isNaN(date.valueOf()) ? "earlier" : dayKey(date);
    let group = groups.find((entry) => entry.key === key);
    if (!group) {
      const label = key === today ? "Today" : key === yesterday ? "Yesterday" : key === "earlier" ? "Earlier"
        : new Intl.DateTimeFormat("en-US", { day: "numeric", month: "short", timeZone, year: "numeric" }).format(date);
      group = { items: [], key, label };
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups;
}

function clockTime(value: string, timeZone: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "";
  return new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", timeZone }).format(date);
}
