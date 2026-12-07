"use client";

import { CheckIcon, CopyIcon } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";

import { PayoutAddressField, type PayoutAddressFieldStatus } from "@/components/participant/payout-address-field";
import { SemanticBadge } from "@/components/product-ui/product-ui";
import { rememberPendingPayoutAddress, takePendingPayoutAddress } from "@/lib/participant-auth-client";
import type {
  ParticipantPayoutAddressHold,
  ParticipantPendingPayoutAddress,
  PayoutAddressSaveResult,
} from "@/lib/participant-contract";

import { ParticipantActionButton } from "./participant-action-button";
import { newRequestId, solText, truncateAddress, utcText } from "./participant-v2-model";
import styles from "./participant-page-v2.module.css";

export type SavePayoutAddress = (input: { address: string; requestId: string }) => Promise<PayoutAddressSaveResult>;

/** What the last save left waiting: a change in its cooling, or one under review. */
type AddressChange = {
  held: ParticipantPayoutAddressHold | null;
  pending: ParticipantPendingPayoutAddress | null;
};

/**
 * The payout-address block of the v2 page. With an address on file it shows
 * the address shortened to first4…last4, a copy control and `Change`, which
 * opens the shared `PayoutAddressField` in place. Without one the field is
 * already open under a prompt, emphasised when earned SOL is waiting. The
 * save flow is the `/me` one: a repeated submit of the same address reuses
 * its request id, and a typed address survives a repeated X sign-in.
 *
 * A changed address waits for its cooling while rewards keep going to the
 * address in force, and a change under review says so (the participant never
 * sees why). Both are shown under the address in force, from the server view
 * and, right after a save, from that save's answer, exactly as `/me` v1 does.
 */
export function ParticipantPayoutPanel({
  address,
  canSubmit,
  className = "",
  fieldId,
  hold = null,
  onReauth,
  onSaved,
  pending = null,
  reserveLamports,
  save,
}: {
  address: string | null;
  canSubmit: boolean;
  className?: string;
  fieldId: string;
  /** A changed address under review, from the server view. */
  hold?: ParticipantPayoutAddressHold | null;
  onReauth: () => void;
  onSaved: (address: string) => void;
  /** A changed address waiting for its cooling, from the server view. */
  pending?: ParticipantPendingPayoutAddress | null;
  reserveLamports: number;
  save: SavePayoutAddress;
}) {
  const [saved, setSaved] = useState<AddressChange | null>(null);
  const change: AddressChange = saved ?? { held: hold, pending };
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [status, setStatus] = useState<PayoutAddressFieldStatus>("idle");
  const [justSaved, setJustSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const pendingRequest = useRef<{ address: string; requestId: string } | null>(null);
  const copyTimer = useRef<number | null>(null);
  /** Where focus goes after the field opens or closes on request, so keyboard users stay in place. */
  const focusAfterToggle = useRef<"field" | "change" | null>(null);

  useEffect(() => {
    const pending = takePendingPayoutAddress();
    if (pending) {
      setValue(pending);
      setEditing(true);
    }
    return () => {
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
    };
  }, []);

  useEffect(() => {
    const target = focusAfterToggle.current;
    if (!target) return;
    focusAfterToggle.current = null;
    document.getElementById(target === "field" ? fieldId : `${fieldId}-change`)?.focus();
  }, [address, editing, fieldId]);

  const hasChange = change.pending !== null || change.held !== null;
  const waiting = !address && !hasChange && reserveLamports > 0;
  const titleId = `${fieldId}-title`;
  const header = (
    <header className={styles.payoutHead}>
      <span className={styles.eyebrow} id={titleId}>Payout address</span>
      {address
        ? <SemanticBadge tone="positive">Set</SemanticBadge>
        : change.held
          ? <SemanticBadge tone="warning">Under review</SemanticBadge>
          : change.pending
            ? <SemanticBadge tone="neutral">Scheduled</SemanticBadge>
            : <SemanticBadge tone={waiting ? "warning" : "neutral"}>Missing</SemanticBadge>}
    </header>
  );

  if (!canSubmit) {
    return (
      <section aria-labelledby={titleId} className={`${styles.cell} ${styles.payout} ${className}`.trim()}>
        {header}
        {address ? (
          <div className={styles.addressRow}>
            <div className={styles.addressValue}><code>{address}</code></div>
          </div>
        ) : null}
        <AddressChangeRow address={address} change={change} />
        {hasChange ? null : (
          <p className={styles.addressNote}>
            {address ? "Address changes aren't available right now." : "Adding an address isn't available right now."}
          </p>
        )}
      </section>
    );
  }

  async function copyAddress() {
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopied(false), 1_600);
    } catch {
      // Clipboard access can be refused; the full address stays in the tooltip.
    }
  }

  if ((address || hasChange) && !editing) {
    const changeButton = (
      <ParticipantActionButton
        id={`${fieldId}-change`}
        onClick={() => {
          setValue(address ?? "");
          setStatus("idle");
          setJustSaved(false);
          focusAfterToggle.current = "field";
          setEditing(true);
        }}
        tone="neutral"
      >
        Change
      </ParticipantActionButton>
    );
    return (
      <section aria-labelledby={titleId} className={`${styles.cell} ${styles.payout} ${className}`.trim()}>
        {header}
        {address ? (
          <div className={styles.addressRow}>
            <div className={styles.addressValue}><code>{address}</code></div>
            <button
              aria-label={copied ? "Address copied" : "Copy payout address"}
              className={styles.iconControl}
              data-copied={copied || undefined}
              onClick={() => void copyAddress()}
              title="Copy the full address"
              type="button"
            >
              {copied ? <CheckIcon aria-hidden="true" size={15} weight="bold" /> : <CopyIcon aria-hidden="true" size={15} />}
            </button>
            {changeButton}
          </div>
        ) : null}
        <AddressChangeRow address={address} change={change} />
        {address ? null : <div className={styles.addressRow}>{changeButton}</div>}
        {justSaved || (address && !hasChange) ? (
          <p className={styles.addressNote} data-tone={justSaved ? "positive" : undefined} role={justSaved ? "status" : undefined}>
            {justSaved ? "Address saved." : "Your rewards are sent to this wallet."}
          </p>
        ) : null}
        <span aria-live="polite" className={styles.visuallyHidden}>{copied ? "Address copied" : ""}</span>
      </section>
    );
  }

  async function handleSubmit() {
    const next = value.trim();
    if (!next) return;
    if (pendingRequest.current?.address !== next) {
      pendingRequest.current = { address: next, requestId: newRequestId() };
    }
    setStatus("saving");
    let result: PayoutAddressSaveResult;
    try {
      result = await save({ address: next, requestId: pendingRequest.current.requestId });
    } catch {
      setStatus("save_unavailable");
      return;
    }
    if (result.status === "saved") {
      pendingRequest.current = null;
      focusAfterToggle.current = "change";
      onSaved(result.payoutAddress?.address ?? next);
      setSaved({ held: null, pending: null });
      setStatus("idle");
      setJustSaved(true);
      setEditing(false);
      return;
    }
    // A change goes to its cooling or to review: the address in force stays, and the
    // block says what is waiting instead of leaving the editor open.
    if ("payoutAddress" in result && (result.status === "scheduled" || result.status === "held")) {
      pendingRequest.current = null;
      focusAfterToggle.current = "change";
      if (result.payoutAddress) onSaved(result.payoutAddress.address);
      setSaved(result.status === "scheduled"
        ? {
            held: null,
            pending: result.pendingPayoutAddress ?? {
              address: next,
              designatedAt: new Date().toISOString(),
              effectiveAt: result.effectiveAt,
              source: "web",
            },
          }
        : { held: { address: next, since: new Date().toISOString() }, pending: result.pendingPayoutAddress });
      setStatus("idle");
      setJustSaved(false);
      setEditing(false);
      return;
    }
    // A broken request id must not be replayed: the next attempt starts a new one.
    if (result.status === "save_reload_required") pendingRequest.current = null;
    setStatus(result.status);
  }

  return (
    <section
      aria-labelledby={titleId}
      className={`${styles.cell} ${styles.payout} ${className}`.trim()}
      data-emphasis={address || hasChange ? undefined : waiting ? "waiting" : "prompt"}
    >
      {header}
      {address || hasChange ? null : (
        <div className={styles.payoutPrompt}>
          <strong>{waiting ? `${solText(reserveLamports)} is waiting for your wallet` : "Add a Solana wallet"}</strong>
          <p>
            {waiting
              ? "Add the Solana wallet it should be paid to. You can change it later."
              : "Your rewards are paid to it. You can change it later."}
          </p>
        </div>
      )}
      <div className={styles.payoutEditor}>
        <PayoutAddressField
          helperText={address ? "A new address takes effect after 24 hours. Rewards until then go to your current address." : undefined}
          id={fieldId}
          label="Solana wallet address"
          onChange={(next) => {
            setValue(next);
            if (status !== "saving" && status !== "idle") setStatus("idle");
          }}
          onReauth={() => {
            rememberPendingPayoutAddress(value);
            onReauth();
          }}
          onSubmit={() => void handleSubmit()}
          status={status}
          value={value}
        />
        {address || hasChange ? (
          <button
            className={styles.textAction}
            disabled={status === "saving"}
            onClick={() => {
              focusAfterToggle.current = "change";
              setEditing(false);
              setStatus("idle");
              pendingRequest.current = null;
            }}
            type="button"
          >
            {address ? `Keep ${truncateAddress(address)}` : "Cancel"}
          </button>
        ) : null}
      </div>
    </section>
  );
}

/**
 * A changed address that has not replaced the one in force yet: waiting for
 * its cooling (with the moment it takes effect) or under review. Rewards keep
 * going to the address in force meanwhile. Renders nothing when neither exists.
 */
function AddressChangeRow({ address, change }: { address: string | null; change: AddressChange }) {
  if (change.pending) {
    return (
      <div className={styles.addressChange} data-kind="scheduled">
        <div className={styles.addressChangeHead}>
          <span className={styles.eyebrow}>New address · scheduled</span>
          <small>takes effect {utcText(change.pending.effectiveAt)}</small>
        </div>
        <div className={styles.addressValue}><code>{change.pending.address}</code></div>
        <p className={styles.addressNote}>Rewards until then go to your current address.</p>
      </div>
    );
  }
  if (change.held) {
    return (
      <div className={styles.addressChange} data-kind="held">
        <div className={styles.addressChangeHead}>
          <span className={styles.eyebrow}>New address · under review</span>
        </div>
        <div className={styles.addressValue}><code>{change.held.address}</code></div>
        <p className={styles.addressNote}>
          {address
            ? "Your current address keeps receiving rewards."
            : "It is under review before it can receive rewards."}
        </p>
      </div>
    );
  }
  return null;
}
