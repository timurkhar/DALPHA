"use client";

import { useEffect, useRef, useState } from "react";

import { ParticipantActionButton } from "@/components/participant/participant-action-button";
import { PayoutAddressField, type PayoutAddressFieldStatus } from "@/components/participant/payout-address-field";
import { PayoutAddressSummary } from "@/components/participant/payout-address-summary";
import { ActionBar } from "@/components/product-ui/product-ui";
import {
  rememberPendingPayoutAddress,
  signInWithX,
  takePendingPayoutAddress,
} from "@/lib/participant-auth-client";
import type {
  ParticipantPayoutAddress as PayoutAddress,
  ParticipantPayoutAddressHold,
  ParticipantPendingPayoutAddress,
  PayoutAddressSaveResult,
  PayoutAddressSaveStatus,
} from "@/lib/participant-contract";

import { savePayoutAddress } from "./actions";

type SavedState = {
  status: PayoutAddressSaveStatus;
  inForce: string | null;
  pending: ParticipantPendingPayoutAddress | null;
  requested: string;
};

/**
 * The payout-address block of `/me`: the address in force with "Change
 * address", or the field. A first address is in force at once; a change waits
 * for its cooling while rewards keep going to the address in force, and a
 * change under review says so. The notice is shown here, where the change was
 * made. A repeated submit of the same address reuses its request id, so the
 * read API treats it as one request. When the X sign-in has to be repeated, the
 * typed address survives the round trip to x.com.
 */
export function ParticipantPayoutAddress({
  canSubmit,
  payoutAddress,
  pendingPayoutAddress = null,
  payoutAddressHold = null,
}: {
  canSubmit: boolean;
  payoutAddress: PayoutAddress | null;
  pendingPayoutAddress?: ParticipantPendingPayoutAddress | null;
  payoutAddressHold?: ParticipantPayoutAddressHold | null;
}) {
  const hasAny = payoutAddress !== null || pendingPayoutAddress !== null || payoutAddressHold !== null;
  const [editing, setEditing] = useState(!hasAny);
  const [value, setValue] = useState(payoutAddress?.address ?? "");
  const [status, setStatus] = useState<PayoutAddressFieldStatus>("idle");
  const [saved, setSaved] = useState<SavedState | null>(null);
  const pendingRequest = useRef<{ address: string; requestId: string } | null>(null);

  useEffect(() => {
    const pending = takePendingPayoutAddress();
    if (pending) {
      setValue(pending);
      setEditing(true);
    }
  }, []);

  const currentAddress = saved ? saved.inForce : payoutAddress?.address ?? null;
  const pending = saved ? saved.pending : pendingPayoutAddress;
  const heldAddress = saved ? (saved.status === "held" ? saved.requested : null) : payoutAddressHold?.address ?? null;
  const note = addressNote({ currentAddress, heldAddress, pending, savedStatus: saved?.status ?? null });

  if (!canSubmit) {
    return (
      <PayoutAddressSummary
        address={currentAddress}
        note={note ?? (currentAddress ? "Address changes aren't available right now." : "Adding an address isn't available right now.")}
      />
    );
  }

  if (!editing && (currentAddress || pending || heldAddress)) {
    return (
      <PayoutAddressSummary
        actions={(
          <ActionBar ariaLabel="Payout address">
            <ParticipantActionButton
              onClick={() => {
                setValue(currentAddress ?? "");
                setStatus("idle");
                setEditing(true);
              }}
              tone="neutral"
            >
              Change address
            </ParticipantActionButton>
          </ActionBar>
        )}
        address={currentAddress}
        note={note}
      />
    );
  }

  async function handleSubmit() {
    const address = value.trim();
    if (!address) return;
    if (pendingRequest.current?.address !== address) {
      pendingRequest.current = { address, requestId: newRequestId() };
    }
    setStatus("saving");
    let result: PayoutAddressSaveResult;
    try {
      result = await savePayoutAddress({ address, requestId: pendingRequest.current.requestId });
    } catch {
      setStatus("save_unavailable");
      return;
    }
    if ("payoutAddress" in result) {
      pendingRequest.current = null;
      setSaved({
        inForce: result.payoutAddress?.address ?? null,
        pending: result.pendingPayoutAddress,
        requested: address,
        status: result.status,
      });
      setStatus("success");
      setEditing(false);
      return;
    }
    // A broken request id must not be replayed: the next attempt starts a new one.
    if (result.status === "save_reload_required") pendingRequest.current = null;
    setStatus(result.status);
  }

  return (
    <PayoutAddressField
      helperText={currentAddress
        ? "A new address takes effect after 24 hours. Rewards until then go to your current address."
        : "This is where your DALPHA rewards will be sent."}
      id="payout-address"
      onChange={(next) => {
        setValue(next);
        if (status !== "saving" && status !== "idle") setStatus("idle");
      }}
      onReauth={() => {
        rememberPendingPayoutAddress(value);
        void signInWithX();
      }}
      onSubmit={() => void handleSubmit()}
      status={status}
      value={value}
    />
  );
}

function addressNote({
  currentAddress,
  heldAddress,
  pending,
  savedStatus,
}: {
  currentAddress: string | null;
  heldAddress: string | null;
  pending: ParticipantPendingPayoutAddress | null;
  savedStatus: PayoutAddressSaveStatus | null;
}): string | undefined {
  if (pending) {
    return `New address ${pending.address} takes effect on ${utcText(pending.effectiveAt)}. Rewards until then go to your current address.`;
  }
  if (heldAddress) {
    return currentAddress
      ? `New address ${heldAddress} is under review. Your current address keeps receiving rewards.`
      : `Address ${heldAddress} is under review before it can receive rewards.`;
  }
  if (savedStatus === "unchanged") return "That is already your payout address.";
  if (savedStatus === "saved") return "Address saved.";
  return undefined;
}

function utcText(value: string | null): string {
  if (!value) return "the end of the review period";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : `${parsed.toISOString().replace("T", " ").slice(0, 16)} UTC`;
}

function newRequestId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
