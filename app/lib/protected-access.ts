export const PROTECTED_SESSION_COOKIE = "dalpha_preview_session";
// Keep the private-beta session durable for day-to-day development while the
// cookie remains host-only, HttpOnly, Secure and SameSite=Lax. Lax (not
// Strict) so the top-level return from x.com to the participant sign-in
// callback still carries it; cross-site POSTs remain without it.
export const PROTECTED_SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

export function protectedRequestHostname(host: string | null): string {
  return (host || "").trim().toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");
}

export function protectedAccessMode(host: string | null): string {
  if (protectedRequestHostname(host) === "preview.dalpha.example") return "protected";
  return process.env.PUBLIC_ACCESS_MODE?.trim().toLowerCase()
    || (process.env.NODE_ENV === "production" ? "protected" : "public");
}

export function protectedAccessConfig() {
  const username = process.env.PUBLIC_BASIC_AUTH_USERNAME?.trim() || "";
  const passwordHash = process.env.PUBLIC_BASIC_AUTH_PASSWORD_SHA256?.trim().toLowerCase() || "";
  return {
    configured: Boolean(username) && /^[a-f0-9]{64}$/.test(passwordHash),
    passwordHash,
    username,
  };
}

export async function protectedSessionToken(username: string, passwordHash: string) {
  return sha256(`dalpha-protected-session-v1\n${username}\n${passwordHash}`);
}

// Checked again by the server reader: a public deployment must never request
// unpublished research, even if an old preview cookie remains in the browser.
export async function hasProtectedResearchSession(): Promise<boolean> {
  const { cookies, headers } = await import("next/headers");
  const requestHeaders = await headers();
  const mode = protectedAccessMode(requestHeaders.get("host"));
  if (mode !== "protected") return false;
  const config = protectedAccessConfig();
  if (!config.configured) return false;
  const session = (await cookies()).get(PROTECTED_SESSION_COOKIE)?.value || "";
  if (constantTimeEqual(session, await protectedSessionToken(config.username, config.passwordHash))) return true;
  const authorization = requestHeaders.get("authorization") || "";
  if (!authorization.startsWith("Basic ")) return false;
  try {
    const decoded = atob(authorization.slice(6));
    const separator = decoded.indexOf(":");
    return separator > 0
      && constantTimeEqual(decoded.slice(0, separator), config.username)
      && await passwordMatches(decoded.slice(separator + 1), config.passwordHash);
  } catch { return false; }
}

export async function passwordMatches(password: string, expectedHash: string) {
  return constantTimeEqual(await sha256(password), expectedHash);
}

export function constantTimeEqual(left: string, right: string) {
  if (left.length !== right.length) return false;
  let different = 0;
  for (let index = 0; index < left.length; index += 1) {
    different |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return different === 0;
}

export async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
