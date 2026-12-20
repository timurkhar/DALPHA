import { WorkspaceCalibrationRail } from "@/components/workspace-calibration-rail";

import styles from "./launchpad.module.css";

const PREVIEW_FIELDS = Array.from({ length: 4 }, (_, index) => index);
const CURVE = "4,52 16,49 28,44 40,39 52,31 64,25 76,17 88,11 100,6";

export function LaunchpadPreview() {
  return (
    <div className={`page-content ${styles.page}`}>
      {/* The notice below is the page's own title; a visible header only
          repeated it above an otherwise empty band. */}
      <h1 className={styles.visuallyHidden}>DALPHA Launchpad</h1>

      <section aria-labelledby="launchpad-preview-title" className={styles.previewBoard}>
        <h2 className={styles.visuallyHidden} id="launchpad-preview-title">Guided launch path preview</h2>

        <div aria-hidden="true" className={styles.previewStage}>
          <div className={styles.previewWorkspace}>
            <div className={styles.previewForm}>
              <span className={styles.previewFormTitle} />
              <div className={styles.previewIdentity}>
                <span className={styles.previewArtwork} />
                <span className={styles.previewIdentityLines}>
                  <i className={styles.previewLabel} />
                  <i className={styles.previewInputWide} />
                  <i className={styles.previewLabelShort} />
                  <i className={styles.previewInput} />
                </span>
              </div>
              {PREVIEW_FIELDS.map((index) => <PreviewField index={index} key={index} />)}
              <span className={styles.previewSubmit} />
            </div>

            <div className={styles.previewSide}>
              <div className={styles.previewCurve}>
                <span className={styles.previewLabel} />
                <svg preserveAspectRatio="none" viewBox="0 0 104 60"><polyline points={CURVE} /></svg>
              </div>
              <div className={styles.previewAttach}>
                <span className={styles.previewLabelShort} />
                <i className={styles.previewLine} />
                <i className={styles.previewLineShort} />
                <i className={styles.previewLine} />
              </div>
            </div>
          </div>
          <div className={styles.previewVeil} />
        </div>

        <div className={styles.previewNotice}>
          <span className={styles.previewBadge}><i /> COMING AFTER LAUNCH</span>
          <strong>DALPHA Launchpad preview</strong>
          <p>
            A planned workspace for token launches and project research.
          </p>
          <small>A preview, not a live launch form.</small>
        </div>
      </section>

      <WorkspaceCalibrationRail label="DALPHA | WHERE ALPHA? / LAUNCHPAD PREVIEW" />
    </div>
  );
}

function PreviewField({ index }: { index: number }) {
  const width = index % 3 === 0 ? styles.previewInputWide : index % 3 === 1 ? styles.previewInput : styles.previewInputShort;
  return (
    <span className={styles.previewField}>
      <i className={styles.previewLabel} />
      <i className={width} />
    </span>
  );
}
