import type { CSSProperties } from "react";

import styles from "./trench-rating.module.css";

export function TrenchRating({
  compact = false,
  tone = "account",
  value,
}: {
  compact?: boolean;
  tone?: "account" | "podium";
  value: number | null;
}) {
  const bounded = value === null ? null : Math.max(0, Math.min(100, value));
  const filled = bounded === null ? 0 : bounded / 20;
  const ratingLabel = bounded === null
    ? "Trench rating is still accumulating evidence"
    : `Trench rating ${filled.toFixed(1)} out of 5`;

  return (
    <span
      aria-label={ratingLabel}
      className={`${styles.trenchRating} ${compact ? styles.trenchRatingCompact : ""}`}
      data-measured={bounded !== null}
      data-tone={tone}
      role="img"
      style={{ "--trench-fill": `${bounded ?? 0}%` } as CSSProperties}
      title={ratingLabel}
    >
      <span aria-hidden="true" className={styles.trenchTrack}>
        <i />
      </span>
      {Array.from({ length: 5 }, (_, index) => {
        const fill = Math.max(0, Math.min(1, filled - index)) * 100;
        return (
          <span className={styles.trenchMark} key={index}>
            <DalphaHelmetGlyph />
            <span className={styles.trenchFill} style={{ width: `${fill}%` }}>
              <DalphaHelmetGlyph />
            </span>
          </span>
        );
      })}
    </span>
  );
}

function DalphaHelmetGlyph() {
  return (
    <svg aria-hidden="true" fill="currentColor" viewBox="0 0 512 512">
      <path d="M231 1C180 6 136 22 104 48 64 81 43 139 37 235l-1 12h38c36 0 43 0 51-4 6-3 15-12 24-26 19-27 29-34 62-40 24-4 42-6 105-10 53-4 83-7 110-13 10-2 23-8 23-10 0-1-2-4-4-8-2-4-7-16-11-27-9-24-15-36-27-54-27-41-64-63-119-71-13-2-49-3-57-3Zm-112 207c7 5 10 13 8 20-5 18-30 17-35-2-1-7 4-16 10-19 5-2 13-2 17 1Z" />
      <path d="M452 174c-5 3-13 6-31 9-27 6-49 8-111 12-57 4-74 6-99 10-26 5-35 11-51 35-16 23-26 31-42 33-14 2-37 2-60 1v22c49 3 76 2 88-2 8-3 18-13 28-28 15-24 27-32 51-37 23-5 52-8 105-11 50-3 73-6 100-10 33-6 60-15 60-21 0-7-4-15-12-26-5-6-9-11-10-11s-3 1-6 4Z" />
      <path d="M272 251c-34 4-40 5-40 6 0 1 1 8 2 16 2 23 3 45 4 77v29h53l-1-20c-1-41-3-82-5-102-1-7 0-7-13-6ZM182 274c-3 3-8 10-12 17-8 13-20 26-28 30l-5 3v52h51V269c0-1-3 2-6 5ZM121 405v20h84v-40h-84v20ZM138 435c-1 1-1 58 0 62 2 8 14 15 24 15 9 0 20-5 24-12 2-4 2-6 2-35v-31h-25c-14 0-25 0-25 1Z" />
    </svg>
  );
}
