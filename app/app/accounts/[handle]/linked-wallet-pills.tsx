"use client";

import { useState } from "react";

import { ChainMark } from "@/components/chain-mark";
import { ActionButton, ActionLink } from "@/components/product-ui/product-ui";
import { chainBadgeLabel, chainMarkSrc } from "@/lib/chain-identity";

export type LinkedWalletPill = {
  address: string;
  chainRef: string;
  href: string;
  label: string;
};

const VISIBLE_WALLETS = 3;

/* The wallets of one account as pills in the "X profile" row: chain mark plus
   the short address, the role and the full address in the tooltip. Past three,
   the rest sit behind one "+N" pill. Renders as siblings of the X pill, so it
   must sit inside the same ActionBar. */
export function LinkedWalletPills({ wallets }: { wallets: LinkedWalletPill[] }) {
  const [expanded, setExpanded] = useState(false);
  const extra = wallets.length - VISIBLE_WALLETS;
  const shown = expanded || extra <= 0 ? wallets : wallets.slice(0, VISIBLE_WALLETS);
  return (
    <>
      {shown.map((wallet, index) => {
        const detail = wallet.address ? `${wallet.label} · ${wallet.address}` : wallet.label;
        return (
          <ActionLink
            ariaLabel={detail}
            href={wallet.href}
            key={`${wallet.address}:${index}`}
            mark={chainMarkSrc(wallet.chainRef)
              ? <ChainMark chainRef={wallet.chainRef} size={11} />
              : chainBadgeLabel(wallet.chainRef)}
            title={detail}
          >
            {shortWalletAddress(wallet.address)}
          </ActionLink>
        );
      })}
      {extra > 0 ? (
        <ActionButton
          aria-expanded={expanded}
          aria-label={expanded ? "Show fewer linked wallets" : `Show ${extra} more linked wallet${extra === 1 ? "" : "s"}`}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? "Less" : `+${extra}`}
        </ActionButton>
      ) : null}
    </>
  );
}

function shortWalletAddress(value: string): string {
  return value.length > 10 ? `${value.slice(0, 4)}…${value.slice(-4)}` : value || "Wallet";
}
