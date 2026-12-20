"use client";

import type { ReactNode } from "react";
import { useState } from "react";

import { EvidenceFeed } from "@/components/product-ui/product-ui";

const PAGE_SIZE = 7;
const POST_PAGE_SIZE = 20;

export function ProgressiveTokenEvidence({
  items,
  variant,
}: {
  items: ReactNode[];
  variant: "feed" | "app" | "onchain";
}) {
  const pageSize = variant === "feed" ? POST_PAGE_SIZE : PAGE_SIZE;
  const [visible, setVisible] = useState(pageSize);
  const children = items.slice(0, visible);
  return (
    <>
      {variant === "feed" ? (
        <EvidenceFeed layout="dossier">{children}</EvidenceFeed>
      ) : (
        <div className={variant === "app" ? "token-app-call-list" : "token-onchain-timeline"}>
          {children}
        </div>
      )}
      {visible < items.length ? (
        <button
          className="token-evidence-load-more"
          onClick={() => setVisible((current) => Math.min(current + pageSize, items.length))}
          type="button"
        >
          Load {Math.min(pageSize, items.length - visible)} more <span>({items.length - visible} remaining)</span>
        </button>
      ) : null}
    </>
  );
}
