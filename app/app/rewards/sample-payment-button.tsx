"use client";

import { useId, useRef, type ReactNode } from "react";
import { ResearchBrowserTime } from "@/components/research-browser-time";
import { numberValue, textValue, type JsonObject } from "@/lib/contracts";
import styles from "./rewards.module.css";

/** Local payment specimens open a receipt; they never invent an explorer link. */
export function SamplePaymentButton({ amount, children, className, row }: {
  amount: string; children: ReactNode; className: string; row: JsonObject;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  if (process.env.NODE_ENV !== "development") return <strong className={className} data-stage="paid">{children}</strong>;
  const author = textValue(row.handle) ? `@${textValue(row.handle)}` : textValue(row.actorKey, "Contributor").replace(/^x:/, "@");
  const epoch = numberValue(row.epochNumber);
  return <>
    <button aria-label={`Example payment ${amount}. View sample receipt`} className={className} data-stage="paid" onClick={() => dialog.current?.showModal()} type="button">{children}</button>
    <dialog aria-labelledby={titleId} className={`${styles.rewardExplanation} ${styles.samplePayment}`} onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }} ref={dialog}>
      <div className={styles.explanationHeader}>
        <div><span>LOCAL DESIGN SAMPLE</span><h2 id={titleId}>Example payment</h2></div>
        <button aria-label="Close example payment" onClick={() => dialog.current?.close()} type="button">×</button>
      </div>
      <dl className={styles.sampleReceipt}>
        <div><dt>Author</dt><dd>{author}</dd></div>
        <div><dt>Amount</dt><dd>{amount}</dd></div>
        <div><dt>Epoch</dt><dd>{epoch === null ? "Not available" : epoch}</dd></div>
        <div><dt>Paid at</dt><dd><ResearchBrowserTime value={textValue(row.finalizedAt) || null} /></dd></div>
        <div><dt>Sample reference</dt><dd>{textValue(row.transactionSignature) || textValue(row.paymentId, "Not available")}</dd></div>
      </dl>
      <p className={styles.explanationFoot}>Illustrative receipt. No funds were transferred and this example has no on-chain transaction.</p>
    </dialog>
  </>;
}
