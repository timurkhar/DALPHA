export const PUBLIC_PRIMARY_ROUTES = [
  "/",
  "/feed",
  "/hot-motion",
  "/social-radar",
  "/intelligence-graph",
  "/alpha-threads",
  "/leaderboard",
  "/token-board",
  "/launchpad",
  "/wallets",
  "/notifications",
  "/journal-brain",
  "/reports",
  "/rewards",
  "/docs",
] as const;

const PUBLIC_ROUTE_PATTERNS = [
  /^\/$/,
  /^\/(feed|hot-motion|social-radar|intelligence-graph|alpha-threads|leaderboard|token-board|launchpad|wallets|notifications|journal-brain|reports|rewards|docs|coming-soon|privacy|terms)\/?$/,
  /^\/tokens\/[^/]+\/?$/,
  /^\/chains\/robinhood\/tokens\/0x[a-fA-F0-9]{40}\/?$/,
  /^\/ticker\/[^/]+\/?$/,
  /^\/accounts\/[^/]+\/?$/,
  /^\/channels\/telegram\/[A-Za-z0-9_]{5,32}\/?$/,
  /^\/narratives\/[^/]+\/?$/,
  /^\/wallets\/(?:solana:mainnet|solana-mainnet)\/[^/]+\/?$/,
  /^\/reports\/[^/]+\/?$/,
  /^\/journal-brain\/[^/]+\/?$/,
  /^\/alpha-threads\/[^/]+\/?$/,
  /^\/api\/search\/?$/,
  /^\/api\/wallets\/?$/,
  /^\/api\/live\/token-board(?:\/stream)?\/?$/,
  /^\/api\/live\/token-chart(?:\/stream)?\/?$/,
  /^\/api\/live\/feed\/?$/,
  /^\/api\/live\/chains\/robinhood\/token-board(?:\/stream)?\/?$/,
  /^\/api\/live\/chains\/robinhood\/tokens\/0x[a-fA-F0-9]{40}\/chart(?:\/stream)?\/?$/,
  /^\/api\/live\/hot-motion\/?$/,
  /^\/api\/live\/rewards\/?$/,
  /^\/api\/live\/social-links\/?$/,
  /^\/api\/public-health\/?$/,
  /^\/api\/public-analytics\/bootstrap\/?$/,
  /^\/ready\/?$/,
  // Participant sign-in: the signed-in page, Better Auth (which answers only
  // its own enabled endpoints) and the site header's sign-in state.
  /^\/me\/?$/,
  /^\/me\/[A-Za-z0-9_]{1,15}\/?$/,
  /^\/api\/participant-auth(?:\/[a-z0-9-]+){1,3}\/?$/,
  /^\/api\/participant\/header\/?$/,
  /^\/api\/participant\/notifications\/?$/,
] as const;

export function isAllowedPublicRoute(pathname: string): boolean {
  return PUBLIC_ROUTE_PATTERNS.some((pattern) => pattern.test(pathname));
}
