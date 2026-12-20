import type { Metadata } from "next";

import { publicApiFetchOrNull } from "@/lib/api";
import { parseRobinhoodTokenBoard, type RobinhoodTokenBoard } from "@/lib/robinhood-market-contract";

import { ChainTokenBoard, type TokenBoardChain } from "./chain-token-board";
import { TokenBoardPreview } from "./token-board-preview";

export const revalidate = 300;
export const metadata: Metadata = { title: "Token Board" };

export default async function PublicTokenBoardPage({ searchParams }: { searchParams: Promise<{ chain?: string }> }) {
  if (process.env.PUBLIC_TOKEN_BOARD_LAUNCH_MODE !== "live") return <TokenBoardPreview />;
  const robinhoodEnabled = process.env.ROBINHOOD_TOKEN_BOARD_PUBLIC_ENABLED === "true";
  const requested = (await searchParams).chain;
  const chain: TokenBoardChain = robinhoodEnabled && requested === "robinhood" ? "robinhood" : "solana";
  let robinhoodBoard: RobinhoodTokenBoard | null = null;
  if (chain === "robinhood") {
    const payload = await publicApiFetchOrNull<unknown>(
      "/api/public/v1/chains/robinhood/token-board/snapshot",
      { revalidateSeconds: 3, timeoutMs: 5_000 },
    );
    robinhoodBoard = parseRobinhoodTokenBoard(payload);
  }
  return <ChainTokenBoard chain={chain} robinhoodBoard={robinhoodBoard} robinhoodEnabled={robinhoodEnabled} />;
}
