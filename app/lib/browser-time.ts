"use client";

import { useEffect, useState } from "react";


export function useBrowserTimeZone(): string {
  const [timeZone, setTimeZone] = useState("UTC");

  useEffect(() => {
    const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (resolved) setTimeZone(resolved);
  }, []);

  return timeZone;
}
