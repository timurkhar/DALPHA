import { CompassIcon } from "@phosphor-icons/react/ssr";
import Link from "next/link";

import { WorkspaceCalibrationRail } from "@/components/workspace-calibration-rail";

import styles from "./status-page.module.css";

const SURFACES = [
  ["/feed", "Feed", "evidence-backed signals"],
  ["/hot-motion", "Hot Motion", "tokens gaining attention"],
  ["/leaderboard", "Leaderboard", "source track records"],
  ["/alpha-threads", "Alpha Threads", "developing research"],
] as const;

export default function NotFound() {
  return (
    <div className={`page-content ${styles.page}`}>
      <section className={styles.panel}>
        <span className={styles.eyebrow}><CompassIcon size={14} weight="duotone" /></span>
        <h1>Page unavailable</h1>
        <p>This page is unavailable or private.</p>
        <div className={styles.actions}>
          <Link className={styles.primary} href="/">Return to Overview</Link>
          <Link href="/feed">Open the Feed</Link>
        </div>
      </section>

      <nav aria-label="Public surfaces" className={styles.surfaces}>
        {SURFACES.map(([href, label, note]) => (
          <Link href={href} key={href}>
            <strong>{label}</strong>
            <span>{note}</span>
          </Link>
        ))}
      </nav>

      <WorkspaceCalibrationRail label="DALPHA | WHERE ALPHA? / ROUTE BOUNDARY" />
    </div>
  );
}
