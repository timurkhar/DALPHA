import type { ReactNode } from "react";

import styles from "./material-live-state.module.css";

export function MaterialLiveState({
  detail,
  icon,
  online,
  title,
}: {
  detail: string;
  icon: ReactNode;
  online: boolean;
  title: string;
}) {
  return (
    <div className={styles.state} data-online={online ? "true" : "false"} role="status">
      <span aria-hidden="true" className={styles.signal}>
        {icon}
        <i /><i /><i />
      </span>
      <div><strong>{title}</strong><small>{detail}</small></div>
    </div>
  );
}
