import type { Metadata } from "next";

import {
  IntelligenceGraph,
  type IntelligenceGraphSnapshot,
} from "@/app/design-system/intelligence-graph/intelligence-graph";
import styles from "@/app/design-system/intelligence-graph/intelligence-graph.module.css";
import { publicApiFetchOrNull } from "@/lib/api";

export const metadata: Metadata = {
  title: "Intelligence Graph",
  description: "A shared atlas of reviewed relationships between the entities currently present in DALPHA.",
};

export const revalidate = 60;

export default async function PublicIntelligenceGraphPage() {
  const snapshot = await publicApiFetchOrNull<IntelligenceGraphSnapshot>(
    "/api/public/v1/intelligence-graph?limit=160&accountLimit=500&windowDays=30",
    { revalidateSeconds: 60, staleIfErrorSeconds: 300 },
  );

  if (!snapshot) {
    return (
      <div className="page-content">
        <section className={styles.empty}>
          <strong>Intelligence graph temporarily unavailable.</strong>
          <span>The last reviewed relationship projection could not be loaded.</span>
        </section>
      </div>
    );
  }

  return <IntelligenceGraph refreshSeconds={60} snapshot={snapshot} />;
}
