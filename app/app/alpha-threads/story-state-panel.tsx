import styles from "./alpha-threads.module.css";

type StoryStatePanelProps = {
  confidence: number | null;
  kind: string;
  marketAvailable: boolean;
  reference: string;
  sources: number;
  state: string;
  variant?: "card" | "detail";
};

export function StoryStatePanel({
  confidence,
  kind,
  marketAvailable,
  reference,
  sources,
  state,
  variant = "card",
}: StoryStatePanelProps) {
  return (
    <div
      aria-label={`${state} story evidence state`}
      className={variant === "detail" ? styles.detailVisual : styles.storyVisual}
      data-state={state.toLowerCase()}
    >
      <div className={styles.visualTop}>
        <span>{reference}</span>
        <strong>{kind}</strong>
      </div>
      <div className={styles.storyStateRead}>
        <span>Current state</span>
        <strong><i aria-hidden="true" />{state}</strong>
      </div>
      <dl className={styles.storyStateFacts}>
        <div>
          <dt>Sources</dt>
          <dd>{new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(sources)}</dd>
        </div>
        <div>
          <dt>Confidence</dt>
          <dd>{confidence === null ? "—" : `${Math.round(confidence * 100)}%`}</dd>
        </div>
        <div>
          <dt>Market</dt>
          <dd data-status={marketAvailable ? "confirmed" : "pending"}>
            {marketAvailable ? "Measured" : "Waiting"}
          </dd>
        </div>
      </dl>
    </div>
  );
}
