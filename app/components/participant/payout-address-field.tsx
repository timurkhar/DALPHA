"use client";

import type { ChangeEvent, FormEvent } from "react";
import { Check } from "lucide-react";

import { ProviderMark } from "@/components/product-ui/product-ui";
import type { PayoutAddressFailureStatus } from "@/lib/participant-contract";

import styles from "./payout-address-field.module.css";

/**
 * Field states. Failure states reuse the read API's codes as internal names;
 * the participant only ever sees the copy below. Codes without their own copy
 * arrive as `save_unavailable` (try again later) or `save_reload_required`
 * (reload and try again).
 */
export type PayoutAddressFieldStatus =
  | "idle"
  | "saving"
  | "success"
  | "scheduled"
  | "held"
  | "unchanged"
  | PayoutAddressFailureStatus;

type StatusCopy = {
  message: string;
  tone: "positive" | "warning" | "negative";
  /** Offer "Sign in with X" next to the message. */
  reauth?: true;
};

const STATUS_COPY: Partial<Record<PayoutAddressFieldStatus, StatusCopy>> = {
  address_check_unavailable: {
    message: "We can't check addresses right now. Try again in a few minutes.",
    tone: "warning",
  },
  address_not_a_wallet: {
    message: "That address is a token or program, not a personal wallet. Use your own wallet address instead.",
    tone: "negative",
  },
  invalid_solana_address: {
    message: "That doesn't look like a valid Solana address. Check for typos and try again.",
    tone: "negative",
  },
  no_active_reward_program: {
    message: "There's no active reward program to attach an address to right now.",
    tone: "warning",
  },
  participant_access_closed: {
    message: "Participant sign-in is closed right now, so the address can't be saved.",
    tone: "warning",
  },
  participant_identity_mismatch: {
    message: "X confirmed a different account. Sign in with the X account you post from.",
    reauth: true,
    tone: "negative",
  },
  participant_not_admitted: {
    message: "This X account isn't part of the reward program yet.",
    tone: "negative",
  },
  participant_not_eligible: {
    message: "Not eligible for rewards.",
    tone: "negative",
  },
  payout_address_not_eligible: {
    message: "This address can't receive rewards.",
    tone: "negative",
  },
  participant_session_invalid: {
    message: "Your session ended. Sign in again to save this address.",
    reauth: true,
    tone: "warning",
  },
  payout_address_change_limit: {
    message: "You've changed your address too many times today. Try again tomorrow.",
    tone: "warning",
  },
  save_reload_required: {
    message: "Something went wrong with this form. Reload the page and try again.",
    tone: "warning",
  },
  save_unavailable: {
    message: "We couldn't save your address right now. Try again in a few minutes.",
    tone: "warning",
  },
  success: {
    message: "Address saved.",
    tone: "positive",
  },
  scheduled: { message: "Address change scheduled. Your current address stays in force until then.", tone: "positive" },
  held: { message: "Address change is under review. Your current address stays in force.", tone: "warning" },
  unchanged: { message: "This address is already in force.", tone: "positive" },
  x_reauth_required: {
    message: "Your X sign-in expired. Sign in again to save this address.",
    reauth: true,
    tone: "warning",
  },
  x_verification_unavailable: {
    message: "We couldn't reach X to confirm your account. Try again in a few minutes.",
    tone: "warning",
  },
};

export interface PayoutAddressFieldProps {
  disabled?: boolean;
  helperText?: string;
  id?: string;
  label?: string;
  onChange: (value: string) => void;
  onReauth?: () => void;
  onSubmit: () => void;
  status: PayoutAddressFieldStatus;
  submitLabel?: string;
  value: string;
}

/**
 * The product's first form-input primitive: a controlled Solana address field
 * with an attached submit control and one status line. The caller owns the
 * value and the status; this component only renders them and never clears
 * the typed value itself, which is what keeps it intact through a sign-in
 * that has to be repeated.
 */
export function PayoutAddressField({
  disabled = false,
  helperText,
  id = "payout-address",
  label = "Payout address",
  onChange,
  onReauth,
  onSubmit,
  status,
  submitLabel = "Save address",
  value,
}: PayoutAddressFieldProps) {
  const saving = status === "saving";
  const copy = STATUS_COPY[status];
  const messageId = `${id}-message`;
  const hasMessage = saving || Boolean(copy) || Boolean(helperText);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!saving && !disabled) onSubmit();
  }

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    onChange(event.target.value);
  }

  return (
    <form className={styles.field} data-status={status} data-tone={copy?.tone} onSubmit={handleSubmit}>
      <label className={styles.label} htmlFor={id}>{label}</label>
      <div className={styles.row}>
        <input
          aria-describedby={hasMessage ? messageId : undefined}
          aria-invalid={copy?.tone === "negative" ? "true" : undefined}
          autoComplete="off"
          className={styles.input}
          disabled={disabled || saving}
          id={id}
          onChange={handleChange}
          placeholder="Solana wallet address"
          spellCheck={false}
          value={value}
        />
        <button
          className={styles.submit}
          disabled={disabled || saving || value.trim().length === 0}
          type="submit"
        >
          {saving ? <SavingMark /> : null}
          <span>{saving ? "Saving" : submitLabel}</span>
        </button>
      </div>
      {hasMessage ? (
        <p className={styles.message} data-tone={saving ? "neutral" : copy?.tone ?? "neutral"} id={messageId} role="status">
          {copy?.tone === "positive" ? <Check aria-hidden="true" size={12} strokeWidth={2.4} /> : null}
          <span>{saving ? "Saving your address…" : copy?.message ?? helperText}</span>
          {copy?.reauth && onReauth ? (
            <button className={styles.reauth} onClick={onReauth} type="button">
              <ProviderMark provider="x" />
              <span>Sign in with X</span>
            </button>
          ) : null}
        </p>
      ) : null}
    </form>
  );
}

function SavingMark() {
  return (
    <i aria-hidden="true" className={styles.savingMark}>
      <b />
      <b />
      <b />
    </i>
  );
}
