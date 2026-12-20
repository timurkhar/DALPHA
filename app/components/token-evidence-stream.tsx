"use client";

import { Boxes } from "lucide-react";
import type { ReactNode } from "react";
import { useCallback, useState } from "react";

import { ProviderMark } from "@/components/product-ui/product-ui";

type EvidenceStream = "social" | "telegram" | "fomo" | "pumpfun" | "onchain";

export function TokenEvidenceStream({
  header,
  initialStream,
  fomoContent,
  fomoCount,
  onchainContent,
  onchainCount,
  pumpfunContent,
  pumpfunCount,
  socialContent,
  socialCount,
  telegramContent,
  telegramCount,
}: {
  header: ReactNode;
  initialStream: EvidenceStream;
  fomoContent: ReactNode;
  fomoCount: number;
  onchainContent: ReactNode;
  onchainCount: number;
  pumpfunContent: ReactNode;
  pumpfunCount: number;
  socialContent: ReactNode;
  socialCount: number;
  telegramContent: ReactNode;
  telegramCount: number;
}) {
  const [activeStream, setActiveStream] = useState<EvidenceStream>(initialStream);

  const selectStream = useCallback((nextStream: EvidenceStream) => {
    setActiveStream(nextStream);

    const url = new URL(window.location.href);
    url.searchParams.set("stream", nextStream);
    url.hash = "social";
    window.history.replaceState(
      window.history.state,
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
  }, []);

  return (
    <>
      <div className="panel-header compact">
        {header}
        <nav className="token-evidence-tabs" aria-label="Evidence timeline source">
          <button
            aria-pressed={activeStream === "social"}
            className={activeStream === "social" ? "active" : ""}
            onClick={() => selectStream("social")}
            type="button"
          >
            <ProviderMark provider="x" />
            <span>X / Twitter</span>
            <strong>{socialCount}</strong>
          </button>
          <button
            aria-pressed={activeStream === "telegram"}
            className={activeStream === "telegram" ? "active" : ""}
            onClick={() => selectStream("telegram")}
            type="button"
          >
            <ProviderMark provider="telegram" />
            <span>Telegram</span>
            <strong>{telegramCount}</strong>
          </button>
          <button
            aria-pressed={activeStream === "fomo"}
            className={activeStream === "fomo" ? "active" : ""}
            onClick={() => selectStream("fomo")}
            type="button"
          >
            <ProviderMark provider="fomo" />
            <span>FOMO call</span>
            <strong>{fomoCount}</strong>
          </button>
          <button
            aria-pressed={activeStream === "pumpfun"}
            className={activeStream === "pumpfun" ? "active" : ""}
            onClick={() => selectStream("pumpfun")}
            type="button"
          >
            <ProviderMark provider="pumpfun" />
            <span>Pump.fun call</span>
            <strong>{pumpfunCount}</strong>
          </button>
          <button
            aria-pressed={activeStream === "onchain"}
            className={activeStream === "onchain" ? "active" : ""}
            onClick={() => selectStream("onchain")}
            type="button"
          >
            <Boxes aria-hidden="true" size={13} />
            <span>On-chain</span>
            <strong>{onchainCount}</strong>
          </button>
        </nav>
      </div>
      <div className="token-evidence-stream-content" data-stream={activeStream}>
        {activeStream === "social"
          ? socialContent
          : activeStream === "telegram"
            ? telegramContent
            : activeStream === "fomo"
              ? fomoContent
              : activeStream === "pumpfun"
                ? pumpfunContent
                : onchainContent}
      </div>
    </>
  );
}
