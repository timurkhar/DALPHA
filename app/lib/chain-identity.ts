/* Chain identity for public surfaces.
   The evidence store emits two spellings of the same chain: CAIP-2
   (`eip155:8453`) and the slug form the public read model uses
   (`base:mainnet`). Both must resolve to the same badge, otherwise a real EVM
   token falls through to a generic label. Slugs and ids mirror the backend
   registry in `src/agent_analysis/chain_identity.py`. */
type ChainIdentity = { badge: string; name: string; mark?: string; markLight?: string };

/* `mark` is a brand logo under /chain-marks. A chain without art keeps its
   text badge rather than borrowing another network's mark. */
const CHAINS: ReadonlyArray<readonly [slug: string, chainId: number | null, identity: ChainIdentity]> = [
  ["solana", null, { badge: "SOL", name: "Solana", mark: "solana" }],
  ["robinhood", 4663, { badge: "RHC", name: "Robinhood Chain", mark: "robinhood", markLight: "robinhood-light" }],
  ["base", 8453, { badge: "BASE", name: "Base", mark: "base" }],
  ["ethereum", 1, { badge: "ETH", name: "Ethereum", mark: "ethereum" }],
  ["bnb", 56, { badge: "BNB", name: "BNB Chain", mark: "bnb" }],
  ["arbitrum", 42161, { badge: "ARB", name: "Arbitrum", mark: "arbitrum" }],
  ["optimism", 10, { badge: "OP", name: "Optimism", mark: "optimism" }],
  ["polygon", 137, { badge: "POL", name: "Polygon", mark: "polygon" }],
  ["avalanche", 43114, { badge: "AVAX", name: "Avalanche", mark: "avalanche" }],
  ["stable", 988, { badge: "STBL", name: "Stable Chain" }],
  ["arc-testnet", 5_042_002, { badge: "ARC", name: "Arc Testnet" }],
];

const BY_SLUG = new Map(CHAINS.map(([slug, , identity]) => [slug, identity]));
const BY_CHAIN_ID = new Map(
  CHAINS.filter(([, chainId]) => chainId !== null).map(([, chainId, identity]) => [String(chainId), identity]),
);

function resolveChain(chainRef: string): ChainIdentity | null {
  const normalized = chainRef.trim().toLowerCase();
  if (!normalized) return null;
  const separator = normalized.indexOf(":");
  if (separator < 0) return BY_SLUG.get(normalized) ?? null;
  const namespace = normalized.slice(0, separator);
  const reference = normalized.slice(separator + 1);
  if (namespace === "eip155") return BY_CHAIN_ID.get(reference) ?? null;
  return BY_SLUG.get(namespace) ?? null;
}

export function chainBadgeLabel(chainRef: string): string {
  const identity = resolveChain(chainRef);
  if (identity) return identity.badge;
  const normalized = chainRef.trim().toLowerCase();
  // An unmapped chain still says which one it is rather than "CHAIN".
  if (normalized.startsWith("eip155:")) return "EVM";
  const namespace = normalized.split(":", 1)[0];
  return namespace ? namespace.slice(0, 5).toUpperCase() : "CHAIN";
}

export function chainDisplayName(chainRef: string): string {
  const identity = resolveChain(chainRef);
  if (identity) return identity.name;
  return chainRef || "Unknown chain";
}

export function chainMarkSrc(chainRef: string): string | null {
  const mark = resolveChain(chainRef)?.mark;
  return mark ? `/chain-marks/${mark}.svg` : null;
}

/* Only for marks that are monochrome and would vanish on the light theme.
   A self-coloured logo returns null and is used as-is in both themes. */
export function chainMarkLightSrc(chainRef: string): string | null {
  const mark = resolveChain(chainRef)?.markLight;
  return mark ? `/chain-marks/${mark}.svg` : null;
}

export function tokenHrefForChain(_chainRef: string, address: string): string {
  // The chain-qualified Robinhood route is a feature-gated market-chart
  // surface, not the universal token dossier. Exact-token evidence always
  // opens the canonical dossier; its stored identity preserves chainRef.
  return `/tokens/${encodeURIComponent(address)}`;
}
