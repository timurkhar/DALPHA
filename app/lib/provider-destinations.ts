export type ActionProvider =
  | "caseui"
  | "dossier"
  | "chart"
  | "x"
  | "telegram"
  | "fomo"
  | "pumpfun"
  | "gmgn"
  | "dexscreener"
  | "solscan"
  | "etherscan"
  | "bscscan"
  | "basescan"
  | "blockscout"
  | "explorer"
  | "website"
  | "external"
  | "terminal";

const EXPLORER_BY_CHAIN: Record<string, ActionProvider> = {
  "solana:mainnet": "solscan",
  "eip155:1": "etherscan",
  "eip155:56": "bscscan",
  "eip155:8453": "basescan",
  "eip155:4663": "blockscout",
};

export function providerForChainExplorer(chainRef: string): ActionProvider {
  return EXPLORER_BY_CHAIN[chainRef.trim().toLowerCase()] ?? "external";
}

export function providerForExternalUrl(value: string): ActionProvider {
  try {
    const hostname = new URL(value).hostname.toLowerCase().replace(/^www\./, "");
    if (hostname === "x.com" || hostname.endsWith(".x.com") || hostname === "twitter.com" || hostname.endsWith(".twitter.com")) return "x";
    if (hostname === "t.me" || hostname === "telegram.me") return "telegram";
    if (hostname === "pump.fun" || hostname.endsWith(".pump.fun")) return "pumpfun";
    if (hostname === "gmgn.ai" || hostname.endsWith(".gmgn.ai")) return "gmgn";
    if (hostname === "dexscreener.com" || hostname.endsWith(".dexscreener.com")) return "dexscreener";
    if (hostname === "solscan.io" || hostname.endsWith(".solscan.io")) return "solscan";
    if (hostname === "etherscan.io" || hostname.endsWith(".etherscan.io")) return "etherscan";
    if (hostname === "bscscan.com" || hostname.endsWith(".bscscan.com")) return "bscscan";
    if (hostname === "basescan.org" || hostname.endsWith(".basescan.org")) return "basescan";
    if (hostname === "blockscout.com" || hostname.endsWith(".blockscout.com")) return "blockscout";
  } catch {
    // Malformed or relative values deliberately receive the neutral destination mark.
  }
  return "external";
}
