"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { useRef } from "react";

import styles from "./evidence-card-rail.module.css";

export function EvidenceCardRail({
  ariaLabel,
  children,
}: {
  ariaLabel: string;
  children: ReactNode;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);

  function move(direction: -1 | 1) {
    const viewport = viewportRef.current;
    if (!viewport) return;
    viewport.scrollBy({
      behavior: "smooth",
      left: direction * Math.max(280, viewport.clientWidth * .92),
    });
  }

  return (
    <div className={styles.rail}>
      <div className={styles.controls}>
        <button aria-label={`Show previous ${ariaLabel}`} onClick={() => move(-1)} type="button">
          <ChevronLeft aria-hidden="true" size={15} />
        </button>
        <button aria-label={`Show next ${ariaLabel}`} onClick={() => move(1)} type="button">
          <ChevronRight aria-hidden="true" size={15} />
        </button>
      </div>
      <div aria-label={ariaLabel} className={styles.viewport} ref={viewportRef} role="region" tabIndex={0}>
        {children}
      </div>
    </div>
  );
}
