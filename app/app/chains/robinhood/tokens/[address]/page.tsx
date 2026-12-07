import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CopyTokenAddress } from "@/components/copy-token-address";
import { ProviderMark, SemanticBadge } from "@/components/product-ui/product-ui";
import { RobinhoodLiveMarketChart } from "@/components/robinhood-live-market-chart";
import { publicApiFetchResult } from "@/lib/api";
import { parseRobinhoodCandleView, type RobinhoodCandleView } from "@/lib/robinhood-market-contract";

import styles from "./robinhood-token.module.css";

const ADDRESS = /^0x[a-f0-9]{40}$/;

export const revalidate = 15;
export const metadata: Metadata = { title: "Exact token market" };

export default async function RobinhoodTokenPage({ params }: { params: Promise<{ address: string }> }) {
  if (process.env.ROBINHOOD_TOKEN_BOARD_PUBLIC_ENABLED !== "true") notFound();
  const address = (await params).address.toLowerCase();
  if (!ADDRESS.test(address)) notFound();
  const result = await publicApiFetchResult<RobinhoodCandleView>(
    `/api/public/v1/chains/robinhood/tokens/${address}/chart?limit=5000`,
    { revalidateSeconds: 15, timeoutMs: 5_000 },
  );
  const chart = result.state === "ok" ? parseRobinhoodCandleView(result.data, address) : null;

  return (
    <div className={`page-content ${styles.page}`}>
      <Link className={`link-pill ${styles.back}`} href="/token-board">Back to Token Board</Link>
      <header className={styles.hero}>
        <div><span>ROBINHOOD CHAIN · EIP155:4663</span><h1>Exact token market</h1><p>3-second price candles and quote volume.</p></div>
        <section><small>ERC-20 address <SemanticBadge tone="asset">RHC</SemanticBadge></small><code>{address}</code><CopyTokenAddress address={address} className={styles.copy} /><a href={`https://robinhoodchain.blockscout.com/token/${address}`} rel="noreferrer" target="_blank"><ProviderMark provider="blockscout" /> Blockscout</a></section>
      </header>
      <section className={styles.chartSection}>
        <header><div><span>Stored market tape</span><h2>Execution price and quote volume</h2></div>{chart ? <small>sequence {chart.producerSequence} · {chart.freshness}</small> : null}</header>
        {chart ? <RobinhoodLiveMarketChart initial={chart} /> : <div className={styles.unavailable}><strong>Robinhood chart unavailable</strong><p>Market chart is temporarily unavailable.</p></div>}
      </section>
    </div>
  );
}
