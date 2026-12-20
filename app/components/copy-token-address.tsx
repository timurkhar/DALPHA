"use client";

import { Check, Copy } from "lucide-react";
import { useState, type ReactNode } from "react";

import styles from "./copy-token-address.module.css";

export function CopyTokenAddress({
  address,
  ariaLabel,
  className,
  label,
  mark,
  showActionLabel = true,
  showTitle = true,
}: {
  address: string;
  ariaLabel?: string;
  className?: string;
  label?: string;
  mark?: ReactNode;
  showActionLabel?: boolean;
  showTitle?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      aria-label={copied ? "Token contract copied" : (ariaLabel ?? "Copy token contract address")}
      className={`${styles.button} ${className ?? ""}`.trim()}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(address);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1_500);
        } catch {
          setCopied(false);
        }
      }}
      title={showTitle ? address : undefined}
      type="button"
    >
      <span data-copy-mark>{copied ? <Check size={13} /> : (mark ?? <Copy size={13} />)}</span>
      <span data-copy-label>{label || (copied ? "Copied" : "Copy")}</span>
      {label && showActionLabel ? <small aria-live="polite">{copied ? "Copied" : "Copy"}</small> : null}
    </button>
  );
}
