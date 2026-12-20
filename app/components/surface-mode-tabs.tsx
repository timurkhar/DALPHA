import type { ReactNode } from "react";
import Link from "next/link";

import styles from "./surface-mode-tabs.module.css";

export function SurfaceModeTabs({
  ariaLabel,
  children,
  className,
}: {
  ariaLabel: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <nav aria-label={ariaLabel} className={`${styles.tabs} ${className ?? ""}`}>
      <div className={styles.menu}>{children}</div>
    </nav>
  );
}

export function SurfaceModeTabButton({
  active,
  icon,
  label,
  note,
  onClick,
}: {
  active: boolean;
  icon: ReactNode;
  label: string;
  note: string;
  onClick: () => void;
}) {
  return (
    <button aria-pressed={active} onClick={onClick} type="button">
      {icon}
      <span><strong>{label}</strong><small>{note}</small></span>
    </button>
  );
}

export function SurfaceModeTabLink({
  active,
  href,
  icon,
  label,
  note,
}: {
  active: boolean;
  href: string;
  icon: ReactNode;
  label: string;
  note: string;
}) {
  return (
    <Link aria-current={active ? "page" : undefined} className={active ? styles.active : ""} href={href}>
      {icon}
      <span><strong>{label}</strong><small>{note}</small></span>
    </Link>
  );
}
