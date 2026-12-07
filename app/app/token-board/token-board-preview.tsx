import {
  GaugeIcon,
  ShieldCheckIcon,
  SwordIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react/ssr";
import { Boxes } from "lucide-react";

import { WorkspaceCalibrationRail } from "@/components/workspace-calibration-rail";

import styles from "./token-board.module.css";

const PREVIEW_ROWS = Array.from({ length: 8 }, (_, index) => index);

export function TokenBoardPreview() {
  return (
    <div className={`page-content ${styles.page}`}>
      <header className={styles.hero}>
        <div className={styles.heroIdentity}>
          <span className={styles.eyebrow}>
            <Boxes size={14} /> ON-CHAIN MARKET VIEW
          </span>
          <h1>Token Board</h1>
        </div>
        <p className={styles.heroBrief}>
          Compare active tokens by rank, holder health, farm risk and short-window flow.
          The live market window opens after launch.
        </p>
        <div aria-label="Token Board launch status" className={styles.previewRuntime}>
          <span className={styles.previewRuntimeMark}>T+</span>
          <div>
            <span>PRE-LAUNCH</span>
            <strong>Market window reserved</strong>
            <small>Live data remains disconnected until launch.</small>
          </div>
        </div>
      </header>

      <section aria-label="Token Board preview fields" className={styles.metrics}>
        <PreviewMetric icon={<GaugeIcon size={17} weight="duotone" />} label="Active tokens" />
        <PreviewMetric icon={<ShieldCheckIcon size={17} weight="duotone" />} label="Ranked now" />
        <PreviewMetric icon={<UsersThreeIcon size={17} weight="duotone" />} label="Holder profiles" />
        <PreviewMetric icon={<SwordIcon size={17} weight="duotone" />} label="PVP groups" />
      </section>

      <section aria-labelledby="token-board-preview-title" className={`${styles.board} ${styles.previewBoard}`}>
        <header className={styles.boardHeader}>
          <div>
            <span>Market window</span>
            <h2 id="token-board-preview-title">Ranked token flow</h2>
          </div>
          <span className={styles.previewHeaderState}>Preview locked</span>
        </header>

        <div aria-hidden="true" className={styles.previewStage}>
          <div className={styles.previewTable}>
            <div className={`${styles.previewRow} ${styles.previewLabels}`}>
              <span>#</span><span>Token · contract · motion</span><span>Rank</span><span>Holder health</span><span>Holders</span><span>Farm</span><span>PVP</span><span>Flow · 15s</span><span>Market cap</span><span>Buy · 15s</span><span>Path · 48s</span>
            </div>
            {PREVIEW_ROWS.map((index) => <PreviewRow index={index} key={index} />)}
          </div>
          <div className={styles.previewVeil} />
        </div>

        <div className={styles.previewNotice}>
          <span className={styles.previewBadge}><i /> COMING AFTER LAUNCH</span>
          <strong>Token Board preview</strong>
          <p>
            The full ranking matrix is reserved here. After launch it will show active
            tokens, holder health, farm risk, PVP groups and measured short-window flow.
          </p>
          <small>Live market data is not available yet.</small>
        </div>
      </section>

      <WorkspaceCalibrationRail label="DALPHA | WHERE ALPHA? / TOKEN BOARD PREVIEW" />
    </div>
  );
}

function PreviewMetric({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <div className={styles.previewMetric}>
      {icon}
      <span><strong>{label}</strong><small>available after launch</small></span>
      <b>—</b>
    </div>
  );
}

function PreviewRow({ index }: { index: number }) {
  const path = index % 3 === 0
    ? "4,28 18,23 31,26 45,13 58,19 72,11 86,16 100,8"
    : index % 3 === 1
    ? "4,14 18,18 31,12 45,21 58,17 72,25 86,20 100,29"
    : "4,26 18,20 31,23 45,17 58,21 72,14 86,18 100,10";
  return (
    <div className={styles.previewRow}>
      <span className={styles.previewRank}>{String(index + 1).padStart(2, "0")}</span>
      <span className={styles.previewToken}><i /><b /><em /></span>
      <span><i className={styles.previewValue} /></span>
      <span><i className={styles.previewValueWide} /></span>
      <span><i className={styles.previewValue} /></span>
      <span><i className={styles.previewSignal} /></span>
      <span><i className={styles.previewPill} /></span>
      <span><i className={styles.previewValueWide} /></span>
      <span><i className={styles.previewValue} /></span>
      <span><i className={styles.previewValue} /></span>
      <span className={styles.previewPath}>
        <svg preserveAspectRatio="none" viewBox="0 0 104 36"><polyline points={path} /></svg>
      </span>
    </div>
  );
}
