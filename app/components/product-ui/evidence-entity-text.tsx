import Link from "next/link";
import type { ReactNode } from "react";

import { tokenHrefForChain } from "@/lib/chain-identity";

export type EvidenceMintRef = {
  chainRef?: string | null;
  value: string;
};

export function EvidenceEntityText({
  accounts = false,
  classNames,
  mints = [],
  text,
  tickers = [],
}: {
  accounts?: boolean;
  classNames?: Partial<Record<"account" | "mint" | "ticker", string>>;
  mints?: EvidenceMintRef[];
  text: string;
  tickers?: string[];
}): ReactNode {
  const knownMints = uniqueMintRefs(mints);
  const knownTickers = uniqueStrings(tickers.map((value) => value.replace(/^\$/, "")));
  const cleaned = cleanEvidenceText(text, knownMints);
  const patterns = [
    ...knownMints.map((item) => escapeRegex(item.value)),
    ...knownTickers.map((ticker) => `\\$${escapeRegex(ticker)}\\b`),
    "\\$[A-Za-z][A-Za-z0-9_]{0,31}\\b",
    ...(accounts ? ["@[A-Za-z0-9_]{1,15}"] : []),
  ].filter(Boolean);

  if (!patterns.length) return cleaned;

  return cleaned.split(new RegExp(`(${patterns.join("|")})`, "gi")).map((piece, index) => {
    const mint = knownMints.find((item) => item.value.toLowerCase() === piece.toLowerCase());
    if (mint) {
      return (
        <Link
          className={classNames?.mint}
          data-evidence-entity="mint"
          href={tokenHrefForChain(mint.chainRef ?? "", mint.value)}
          key={`mint:${index}`}
        >
          {piece}
        </Link>
      );
    }

    if (piece.startsWith("$")) {
      const exactTicker = knownTickers.find((item) => `$${item}`.toLowerCase() === piece.toLowerCase());
      const ticker = exactTicker ?? piece.slice(1).toUpperCase();
      const exactMint = exactTicker && knownMints.length === 1 ? knownMints[0] : null;
      return (
        <Link
          className={classNames?.ticker}
          data-evidence-entity={exactMint ? "mint" : "ticker"}
          href={exactMint
            ? tokenHrefForChain(exactMint.chainRef ?? "", exactMint.value)
            : `/ticker/${encodeURIComponent(ticker)}`}
          key={`ticker:${index}`}
        >
          {piece}
        </Link>
      );
    }

    if (accounts && piece.startsWith("@")) {
      const handle = piece.slice(1);
      return (
        <Link
          className={classNames?.account}
          data-evidence-entity="account"
          href={`/accounts/${encodeURIComponent(handle)}`}
          key={`account:${index}`}
        >
          {piece}
        </Link>
      );
    }

    return piece;
  });
}

function cleanEvidenceText(text: string, mints: EvidenceMintRef[]): string {
  const mintPatterns = mints.map((item) => escapeRegex(item.value)).filter(Boolean);
  const withoutKnownChainPrefixes = mintPatterns.length
    ? text.replace(
        new RegExp(
          `\\b(?:solana|ethereum|eth|base|bsc)(?::mainnet)?:\\s*(?=${mintPatterns.join("|")})`,
          "gi",
        ),
        "",
      )
    : text;
  return withoutKnownChainPrefixes
    .replace(/https?:\/\/t\.co\/\S+/gi, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function uniqueMintRefs(values: EvidenceMintRef[]): EvidenceMintRef[] {
  const seen = new Set<string>();
  return values.filter((item) => {
    const key = item.value.trim().toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).map((item) => ({ ...item, value: item.value.trim() }));
}

function uniqueStrings(values: string[]): string[] {
  const seen = new Set<string>();
  return values.map((value) => value.trim()).filter((value) => {
    const key = value.toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
