import Link from "next/link";

import type { RobinhoodTokenBoard } from "@/lib/robinhood-market-contract";

import { RobinhoodTokenBoardLive } from "./robinhood-token-board-live";
import styles from "./token-board.module.css";
import { TokenBoardLive } from "./token-board-live";

export type TokenBoardChain = "solana" | "robinhood";

export function ChainTokenBoard({ robinhoodEnabled, chain, robinhoodBoard }: { robinhoodEnabled: boolean; chain: TokenBoardChain; robinhoodBoard: RobinhoodTokenBoard | null }) {
  if (!robinhoodEnabled) return <TokenBoardLive />;
  return (
    <div className={`page-content ${styles.page}`}>
      <nav aria-label="Token Board network" className={styles.chainSwitch}>
        <span>Network</span>
        <Link aria-current={chain === "solana" ? "page" : undefined} href="/token-board">Solana</Link>
        <Link aria-current={chain === "robinhood" ? "page" : undefined} href="/token-board?chain=robinhood">Robinhood Chain</Link>
      </nav>
      {chain === "solana" ? <TokenBoardLive embedded /> : <RobinhoodTokenBoardLive initial={robinhoodBoard} />}
    </div>
  );
}
