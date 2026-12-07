import { NotificationProceduralMark, type NotificationMarkKind } from "./procedural-mark";
import styles from "./procedural-mark-catalogue.module.css";

type MarkStudy = {
  category: "Brain" | "Market" | "On-chain" | "Signal" | "Social" | "System";
  kind: NotificationMarkKind;
  label: string;
  note: string;
  tone: "negative" | "personal" | "positive" | "signal" | "warning";
};

export const PROCEDURAL_MARK_STUDIES: MarkStudy[] = [
  { category: "Signal", kind: "signal", label: "First contact", note: "One trace enters the evidence field", tone: "signal" },
  { category: "Social", kind: "social-burst", label: "Social burst", note: "Attention expands from one source", tone: "signal" },
  { category: "Signal", kind: "convergence", label: "Source convergence", note: "Independent paths resolve together", tone: "positive" },
  { category: "On-chain", kind: "wallet-cluster", label: "Wallet cluster", note: "Related actors form a bounded group", tone: "positive" },
  { category: "On-chain", kind: "onchain", label: "On-chain proof", note: "Two linked blocks confirm the event", tone: "positive" },
  { category: "Social", kind: "attention", label: "Attention rise", note: "Velocity increases across the field", tone: "warning" },
  { category: "Market", kind: "liquidity", label: "Liquidity shift", note: "Depth gathers around the active level", tone: "warning" },
  { category: "Market", kind: "outcome", label: "Measured outcome", note: "Call, current and peak stay comparable", tone: "positive" },
  { category: "Brain", kind: "state", label: "State change", note: "The signal crosses a decision threshold", tone: "signal" },
  { category: "System", kind: "anomaly", label: "Anomaly watch", note: "A deviation appears inside the field", tone: "warning" },
  { category: "Brain", kind: "correction", label: "Correction", note: "The prior trace breaks and reconnects", tone: "negative" },
  { category: "System", kind: "personal", label: "Personal rule", note: "A user-owned notification boundary", tone: "personal" },
  { category: "Brain", kind: "narrative", label: "Narrative forming", note: "Separate observations become one thesis", tone: "signal" },
  { category: "Social", kind: "caller-quality", label: "Caller quality", note: "Calls resolve against measured outcomes", tone: "positive" },
  { category: "Market", kind: "lifecycle", label: "Token lifecycle", note: "Launch, graduation and market state stay linked", tone: "signal" },
  { category: "System", kind: "freshness", label: "Data freshness", note: "The evidence window approaches staleness", tone: "warning" },
  { category: "Brain", kind: "confidence", label: "Confidence change", note: "Evidence bands converge on a decision", tone: "positive" },
  { category: "On-chain", kind: "chain-identity", label: "Chain identity", note: "Contract context stays visible across surfaces", tone: "personal" },
];

export function ProceduralMarkCatalogue() {
  return (
    <div className={styles.catalogue}>
      {PROCEDURAL_MARK_STUDIES.map((study) => (
        <article className={styles.study} data-tone={study.tone} key={study.kind}>
          <span className={styles.canvas}><NotificationProceduralMark kind={study.kind} /></span>
          <div><strong>{study.label}</strong><p>{study.note}</p></div>
          <small>{study.category}</small>
        </article>
      ))}
    </div>
  );
}
