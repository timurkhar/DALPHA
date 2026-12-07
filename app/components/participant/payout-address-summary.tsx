import type { ReactNode } from "react";

import styles from "./participant-profile.module.css";

/** The payout address on file, in full (or only the note when there is none), with an optional action row. */
export function PayoutAddressSummary({
  actions,
  address,
  label = "Payout address",
  note,
}: {
  actions?: ReactNode;
  address: string | null;
  label?: string;
  note?: string;
}) {
  return (
    <div className={styles.addressBlock}>
      <span className={styles.addressLabel}>{label}</span>
      {address ? <code className={styles.addressValue}>{address}</code> : null}
      {note ? <p className={styles.addressNote}>{note}</p> : null}
      {actions}
    </div>
  );
}
