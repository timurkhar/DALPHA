import type { ReactNode } from "react";

import styles from "./legal-document.module.css";

/** The current version of both legal pages. Change it with any change to either text. */
export const LEGAL_EFFECTIVE_DATE = "2026-09-28";

const CONTACT_URL = "https://x.com/dalpha_trench";

/**
 * A public legal page (/privacy, /terms): one bounded reading column in the
 * documentation typography (docs-article-header and docs-prose). Both routes
 * open without the preview password because X links to them from its sign-in
 * consent screen.
 */
export function LegalDocument({ children, title }: { children: ReactNode; title: string }) {
  return (
    <div className={styles.page}>
      <article className={`docs-article ${styles.document}`}>
        <header className="docs-article-header">
          <span>DALPHA / Legal</span>
          <h1>{title}</h1>
          <p>
            Effective <time dateTime={LEGAL_EFFECTIVE_DATE}>{LEGAL_EFFECTIVE_DATE}</time>
          </p>
        </header>
        <div className="docs-prose">{children}</div>
      </article>
    </div>
  );
}

/** The only contact channel: a DM to @dalpha_trench on X. */
export function LegalContactLink() {
  return (
    <a href={CONTACT_URL} rel="noreferrer" target="_blank">
      @dalpha_trench
    </a>
  );
}
