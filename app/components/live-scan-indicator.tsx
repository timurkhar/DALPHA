"use client";

import { Radar } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

export function LiveScanIndicator({
  label = "Scanning live signals",
  intervalMs = 15_000,
}: {
  label?: string;
  intervalMs?: number;
}) {
  const router = useRouter();

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, Math.max(1_000, intervalMs));
    return () => window.clearInterval(timer);
  }, [intervalMs, router]);

  return (
    <span className="live-scan-indicator" title="This view refreshes automatically">
      <span className="live-scan-radar" aria-hidden="true"><Radar size={14} /></span>
      <span>{label}</span>
      <i aria-hidden="true"><b /><b /><b /></i>
    </span>
  );
}
