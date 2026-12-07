"use client";

import { useBrowserTimeZone } from "@/lib/browser-time";

type TimeFormat = "clock" | "clock-seconds" | "day" | "date" | "date-time";

export function ResearchBrowserTime({
  className,
  format = "date-time",
  uppercase = false,
  value,
}: {
  className?: string;
  format?: TimeFormat;
  uppercase?: boolean;
  value?: string | null;
}) {
  const timeZone = useBrowserTimeZone();
  const text = formatTime(value, timeZone, format);
  return (
    <time
      className={className}
      dateTime={value || undefined}
      data-browser-time-zone={timeZone}
      title={timeZone}
    >
      {uppercase ? text.toUpperCase() : text}
    </time>
  );
}

export function ResearchBrowserTimeZone() {
  const timeZone = useBrowserTimeZone();
  return <span data-browser-time-zone={timeZone}>Local time · {zoneName(timeZone)}</span>;
}

export function ResearchBrowserTimeRange({
  className,
  end,
  start,
}: {
  className?: string;
  end?: string | null;
  start?: string | null;
}) {
  return (
    <span className={className} data-browser-time-range="true">
      <ResearchBrowserTime format="date" value={start} /> · <ResearchBrowserTime format="clock" value={start} />–<ResearchBrowserTime format="clock" value={end} />
    </span>
  );
}

function formatTime(value: string | null | undefined, timeZone: string, format: TimeFormat) {
  if (!value) return format === "clock" || format === "clock-seconds" ? "--:--" : "Not available";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return format === "clock" || format === "clock-seconds" ? "--:--" : "Not available";
  const options: Intl.DateTimeFormatOptions = format === "clock"
    ? { hour: "2-digit", minute: "2-digit", hour12: false, timeZone }
    : format === "clock-seconds"
      ? { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false, timeZone }
      : format === "day"
        ? { day: "2-digit", month: "short", timeZone }
        : format === "date"
          ? { day: "2-digit", month: "short", year: "numeric", timeZone }
          : { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone };
  return new Intl.DateTimeFormat("en-GB", options).format(date);
}

function zoneName(timeZone: string) {
  const part = new Intl.DateTimeFormat("en-GB", { timeZone, timeZoneName: "short" })
    .formatToParts(new Date())
    .find((item) => item.type === "timeZoneName")?.value;
  return part || timeZone;
}
