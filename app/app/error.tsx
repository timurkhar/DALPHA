"use client";

import { ArrowClockwiseIcon, WarningIcon } from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect } from "react";

import styles from "./status-page.module.css";

export default function PublicSurfaceError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("public surface error", error);
  }, [error]);

  return (
    <div className={`page-content ${styles.page}`}>
      <section className={styles.panel}>
        <span className={styles.eyebrow}><WarningIcon size={14} weight="duotone" /></span>
        <h1>Couldn’t load this page</h1>
        <p>Please try again.</p>
        {/* The digest is the only handle that ties this screen to a server log
            line, so it is shown rather than swallowed. */}
        {error.digest ? <code className={styles.reference}>Reference {error.digest}</code> : null}
        <div className={styles.actions}>
          <button className={styles.primary} onClick={() => reset()} type="button">
            <ArrowClockwiseIcon size={13} /> Try again
          </button>
          <Link href="/">Return to Overview</Link>
        </div>
      </section>
    </div>
  );
}
