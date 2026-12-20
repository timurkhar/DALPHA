"use client";

import type { ReactNode } from "react";
import { useEffect, useRef } from "react";

export function ResponsiveDetails({
  className,
  summary,
  children,
  desktopOpen = true,
}: {
  className: string;
  summary: ReactNode;
  children: ReactNode;
  desktopOpen?: boolean;
}) {
  const ref = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 780px)");
    const applyViewportDefault = () => {
      if (ref.current) ref.current.open = desktopOpen && !media.matches;
    };
    applyViewportDefault();
    media.addEventListener("change", applyViewportDefault);
    return () => media.removeEventListener("change", applyViewportDefault);
  }, [desktopOpen]);

  return (
    <details className={className} ref={ref}>
      <summary>{summary}</summary>
      {children}
    </details>
  );
}
