import { CaseuiLoadingEye } from "@/components/dalpha-loading-eye";

import styles from "./loading.module.css";

export default function Loading() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading public page"
      className={`page-content ${styles.page}`}
    >
      <CaseuiLoadingEye
        className={styles.eye}
        detail=""
        label="Loading…"
      >
        <div className={styles.copy}>
          <strong>Loading…</strong>
        </div>
      </CaseuiLoadingEye>
    </div>
  );
}
