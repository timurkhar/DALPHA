import "server-only";

import { type JsonObject } from "@/lib/contracts";
import {
  parseAdmission,
  parseAdmissionMode,
  type ParticipantAdmission,
  type ParticipantAdmissionMode,
} from "@/lib/participant-contract";

/**
 * Server-side client for the participant routes of the public gateway.
 *
 * It deliberately does not reuse `publicApiFetch`: that helper keeps a
 * per-path "last good" copy in memory and every participant shares the same
 * path, so an error could serve one participant another participant's view.
 * Participant calls are never cached, never fall back and never log tokens.
 */

const PARTICIPANT_PREFIX = "/api/public/v1/participant/";
const MODE_CACHE_TTL_MS = 10_000;

export type ParticipantGatewayResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number | null; code: string | null; detail: JsonObject | null };

type ParticipantRequest = {
  method?: "GET" | "POST";
  path: string;
  sessionToken?: string;
  xAccessToken?: string;
  body?: unknown;
  timeoutMs?: number;
};

export async function participantGatewayRequest<T = unknown>({
  body,
  method = "GET",
  path,
  sessionToken,
  timeoutMs = 8_000,
  xAccessToken,
}: ParticipantRequest): Promise<ParticipantGatewayResult<T>> {
  if (!path.startsWith(PARTICIPANT_PREFIX) || path.includes("..")) {
    throw new Error("participantGatewayRequest only accepts /api/public/v1/participant/* routes");
  }
  const baseUrl = (process.env.PUBLIC_GATEWAY_BASE_URL ?? "").trim().replace(/\/$/, "");
  const serviceToken = (process.env.PUBLIC_GATEWAY_SERVICE_TOKEN ?? "").trim();
  if (!baseUrl || !serviceToken) return { ok: false, status: null, code: null, detail: null };

  const headers: Record<string, string> = {
    Accept: "application/json",
    "x-public-service-token": serviceToken,
  };
  if (sessionToken) headers["x-dalpha-participant-session"] = sessionToken;
  if (xAccessToken) headers["x-dalpha-x-access-token"] = xAccessToken;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  try {
    const response = await fetch(`${baseUrl}${path}`, {
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      headers,
      method,
      signal: AbortSignal.timeout(timeoutMs),
    });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) return { ok: false, status: response.status, code: errorCode(payload), detail: errorDetail(payload) };
    return { ok: true, status: response.status, data: payload as T };
  } catch {
    return { ok: false, status: null, code: null, detail: null };
  }
}

/** `{"detail":{...}}` → the detail object; anything else → null. */
function errorDetail(payload: unknown): JsonObject | null {
  if (!payload || typeof payload !== "object") return null;
  const detail = (payload as { detail?: unknown }).detail;
  return detail && typeof detail === "object" && !Array.isArray(detail) ? detail as JsonObject : null;
}

/** `{"detail":{"code","message"}}` → `code`; anything else → null. */
function errorCode(payload: unknown): string | null {
  const code = errorDetail(payload)?.code;
  return typeof code === "string" && code ? code : null;
}

type ModeCache = {
  entry: { mode: ParticipantAdmissionMode | null; storedAt: number } | null;
  inFlight: Promise<ParticipantAdmissionMode | null> | null;
};

// One copy per process: route handlers and pages may load separate instances
// of this module, and the header and `/me` must see the same answer.
const modeCacheHolder = globalThis as typeof globalThis & { __dalphaParticipantModeCache?: ModeCache };
const modeCache: ModeCache = modeCacheHolder.__dalphaParticipantModeCache ??= { entry: null, inFlight: null };

/**
 * The global sign-in mode, without a participant. The site header reads it on
 * every page view, so answers (including failures) are kept for a few seconds;
 * `/me` passes `maxAgeMs: 0` to read it fresh, which also refreshes the copy.
 * Returns null when the gateway cannot answer.
 */
export async function readParticipantAdmissionMode(
  { maxAgeMs = MODE_CACHE_TTL_MS }: { maxAgeMs?: number } = {},
): Promise<ParticipantAdmissionMode | null> {
  const cached = modeCache.entry;
  if (cached && Date.now() - cached.storedAt < maxAgeMs) return cached.mode;
  if (maxAgeMs > 0 && modeCache.inFlight) return modeCache.inFlight;
  const pending = (async () => {
    const result = await participantGatewayRequest({ path: "/api/public/v1/participant/admission", timeoutMs: 2_500 });
    const mode = result.ok ? parseAdmissionMode((result.data as { mode?: unknown } | null)?.mode) : null;
    modeCache.entry = { mode, storedAt: Date.now() };
    return mode;
  })();
  modeCache.inFlight = pending;
  try {
    return await pending;
  } finally {
    if (modeCache.inFlight === pending) modeCache.inFlight = null;
  }
}

/** Admission for one X account, asked by the sign-in hook. Never cached. */
export async function readParticipantAdmission(xUserId: string): Promise<ParticipantAdmission | null> {
  const result = await participantGatewayRequest({
    path: `/api/public/v1/participant/admission?x_user_id=${encodeURIComponent(xUserId)}`,
    timeoutMs: 5_000,
  });
  return result.ok ? parseAdmission(result.data) : null;
}
