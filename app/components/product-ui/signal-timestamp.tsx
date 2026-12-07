"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";

export function SignalTimestamp({
  absolute,
  className,
  detail,
  title,
  value,
}: {
  absolute: string;
  className?: string;
  detail?: ReactNode;
  title?: string;
  value?: string;
}) {
  const [relative, setRelative] = useState<string | null>(null);

  useEffect(() => {
    if (!value) {
      setRelative(null);
      return;
    }
    const update = () => setRelative(formatRelativeTimestamp(value, Date.now()));
    update();
    const interval = window.setInterval(update, 60_000);
    return () => window.clearInterval(interval);
  }, [value]);

  return (
    <time className={className} dateTime={value || undefined} data-signal-timestamp="footer" title={title}>
      {detail ? (
        <>
          <span data-signal-time-primary>
            <strong>{absolute}</strong>
            {relative ? <small>{relative}</small> : null}
          </span>
          <small data-signal-time-detail>{detail}</small>
        </>
      ) : (
        <>
          <strong>{absolute}</strong>
          {relative ? <small>{relative}</small> : null}
        </>
      )}
    </time>
  );
}

function formatRelativeTimestamp(value: string, now: number): string {
  const eventAt = new Date(value).getTime();
  if (!Number.isFinite(eventAt)) return "time unavailable";
  const elapsedSeconds = Math.max(0, Math.floor((now - eventAt) / 1_000));
  if (elapsedSeconds < 45) return "just now";
  const minutes = Math.floor(elapsedSeconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days < 14) return `${days} d ago`;
  const weeks = Math.floor(days / 7);
  if (weeks < 9) return `${weeks} wk ago`;
  const months = Math.floor(days / 30);
  return `${months} mo ago`;
}
