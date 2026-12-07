import type { Metadata } from "next";
import type { ReactNode } from "react";
import {
  DatabaseIcon,
  IdentificationCardIcon,
  NetworkIcon,
  WalletIcon,
} from "@phosphor-icons/react/ssr";

import { publicApiFetchOrNull } from "@/lib/api";
import {
  numberValue,
  objectValue,
  type JsonObject,
} from "@/lib/contracts";

import { WalletDirectoryClient } from "./wallet-directory-client";
import styles from "./wallets.module.css";

export const revalidate = 30;
export const metadata: Metadata = { title: "Wallets" };
const PAGE_SIZE = 50;

export default async function WalletsPage({
  searchParams,
}: {
  searchParams: Promise<{ cursor?: string; direction?: string; page?: string; q?: string }>;
}) {
  const query = await searchParams;
  const page = positiveInteger(query.page);
  const search = String(query.q ?? "").trim().slice(0, 120);
  const cursor = String(query.cursor ?? "").trim().slice(0, 512);
  const direction = query.direction === "previous" ? "previous" : "next";
  const payload = await publicApiFetchOrNull<JsonObject>(
    `/api/public/v1/wallets?chain_ref=solana%3Amainnet&page=${page}&pageSize=${PAGE_SIZE}${search ? `&q=${encodeURIComponent(search)}` : ""}${cursor ? `&cursor=${encodeURIComponent(cursor)}&direction=${direction}` : ""}`,
    { revalidateSeconds: 30, staleIfErrorSeconds: 900, timeoutMs: 12_000 },
  );
  const metrics = objectValue(payload?.metrics);

  return (
    <div className="page-content public-wallets-page">
      <div className="page-heading public-wallets-heading">
        <div>
          <h1>Wallet Intelligence</h1>
          <p>Explore wallets and linked accounts.</p>
        </div>
      </div>

      <section aria-label="Wallet database coverage" className={`public-wallet-stat-grid ${styles.directoryStats}`}>
        <WalletStat icon={<DatabaseIcon size={18} weight="light" />} label="Wallets observed" value={displayMetric(metrics.observedWallets)} note="observed public addresses" />
        <WalletStat icon={<IdentificationCardIcon size={18} weight="light" />} label="Identified" value={displayMetric(metrics.labeledWallets)} note="labels, tags or public identity" />
        <WalletStat icon={<NetworkIcon size={18} weight="light" />} label="Linked accounts" value={displayMetric(metrics.linkedAccounts ?? metrics.linkedWallets)} note="" />
        <WalletStat icon={<WalletIcon size={18} weight="light" />} label="Evidence depth" value={displayMetric(metrics.evidencePacks)} note="source-backed wallet observations" />
      </section>

      <WalletDirectoryClient initialPage={page} initialPayload={payload} initialQuery={search} />
    </div>
  );
}

function positiveInteger(value: string | undefined) {
  const parsed = Number(value ?? 1);
  return Number.isFinite(parsed) ? Math.max(1, Math.floor(parsed)) : 1;
}

function WalletStat({
  icon,
  label,
  note,
  value,
}: {
  icon: ReactNode;
  label: string;
  note: string;
  value: string;
}) {
  return <article><span>{icon}{label}</span><strong>{value}</strong><small>{note}</small></article>;
}

function displayMetric(value: unknown) {
  const parsed = numberValue(value);
  return parsed === null ? "—" : new Intl.NumberFormat("en-US").format(Math.max(0, Math.round(parsed)));
}
