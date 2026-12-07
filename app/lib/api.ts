type PublicFetchOptions = {
  revalidateSeconds?: number;
  staleIfErrorSeconds?: number;
  timeoutMs?: number;
  protectedResearch?: boolean;
};

export type PublicApiFetchResult<T> =
  | { state: "ok"; status: number; data: T; freshness?: "fresh" | "stale"; cacheAgeSeconds?: number }
  | { state: "not-found"; status: 404; data: null }
  | { state: "unavailable"; status: number | null; data: null };

const PUBLIC_PREFIX = "/api/public/v1/";
const MAX_LAST_GOOD_ENTRIES = 64;
const lastGood = new Map<string, { data: unknown; storedAt: number }>();

function rememberLastGood<T>(path: string, data: T, storedAt = Date.now()) {
  if (!lastGood.has(path) && lastGood.size >= MAX_LAST_GOOD_ENTRIES) {
    const oldest = lastGood.keys().next().value;
    if (oldest) lastGood.delete(oldest);
  }
  lastGood.set(path, { data, storedAt });
}

function unavailableOrLastGood<T>(
  path: string,
  options: PublicFetchOptions,
  status: number | null,
): PublicApiFetchResult<T> {
  const entry = lastGood.get(path);
  const maxAgeMs = Math.max(0, options.staleIfErrorSeconds ?? 300) * 1_000;
  if (entry && maxAgeMs > 0 && Date.now() - entry.storedAt <= maxAgeMs && matchesPublicContract(path, entry.data)) {
    return { state: "ok", status: 200, data: entry.data as T, freshness: "stale", cacheAgeSeconds: Math.max(0, (Date.now() - entry.storedAt) / 1_000) };
  }
  return { state: "unavailable", status, data: null };
}

function matchesPublicContract(path: string, data: unknown): boolean {
  if (path !== "/api/public/v1/rewards") return true;
  return data !== null && typeof data === "object" && !Array.isArray(data)
    && (data as { contract?: unknown }).contract === "public_reward_overview_v1";
}

export async function publicApiFetchResult<T>(
  path: string,
  options: PublicFetchOptions = {},
): Promise<PublicApiFetchResult<T>> {
  if (!path.startsWith(PUBLIC_PREFIX) || path.includes("..")) {
    throw new Error("publicApiFetch only accepts /api/public/v1/* GET routes");
  }
  const researchRoute = /^\/api\/public\/v1\/research\//.test(path);
  if (researchRoute || (options.protectedResearch && /^\/api\/public\/v1\/alpha-stories(?:[/?]|$)/.test(path))) {
    const { hasProtectedResearchSession } = await import("./protected-access");
    const preview = await hasProtectedResearchSession();
    if (preview || researchRoute) {
      const origin = (process.env.PUBLIC_GATEWAY_BASE_URL ?? "").replace(/\/$/, "");
      const serviceToken = process.env.PUBLIC_GATEWAY_SERVICE_TOKEN ?? "";
      if (!origin || !serviceToken) return { state: "unavailable", status: null, data: null };
      try {
        const response = await fetch(`${origin}${path}`, {
          headers: { Accept: "application/json", "x-public-service-token": serviceToken, ...(preview ? { "x-dalpha-research-preview": "1" } : {}) },
          cache: "no-store",
          signal: AbortSignal.timeout(options.timeoutMs ?? 10_000),
        });
        if (response.status === 404) return { state: "not-found", status: 404, data: null };
        if (!response.ok) return { state: "unavailable", status: response.status, data: null };
        return { state: "ok", status: 200, data: await response.json() as T };
      } catch { return { state: "unavailable", status: null, data: null }; }
    }
  }
  if (
    process.env.NODE_ENV === "development"
    && !researchRoute
    && !options.protectedResearch
  ) {
    const { readLocalVisualSnapshot } = await import("./local-visual-snapshot");
    const snapshot = await readLocalVisualSnapshot<T>(path);
    if (snapshot !== null && matchesPublicContract(path, snapshot)) {
      rememberLastGood(path, snapshot);
      return { state: "ok", status: 200, data: snapshot };
    }
  }
  const baseUrl = (process.env.PUBLIC_GATEWAY_BASE_URL ?? "").replace(/\/$/, "");
  const token = process.env.PUBLIC_GATEWAY_SERVICE_TOKEN ?? "";
  if (!baseUrl || !token) {
    return unavailableOrLastGood(path, options, null);
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 8_000);
  try {
    const response = await fetch(`${baseUrl}${path}`, {
      method: "GET",
      headers: {
        Accept: "application/json",
        "x-public-service-token": token,
      },
      cache: options.revalidateSeconds === 0 ? "no-store" : "force-cache",
      next: { revalidate: options.revalidateSeconds ?? 30 },
      signal: controller.signal,
    });
    if (response.status === 404) {
      return { state: "not-found", status: 404, data: null };
    }
    if (!response.ok) {
      return unavailableOrLastGood(path, options, response.status);
    }
    try {
      const data = await response.json() as T;
      if (!matchesPublicContract(path, data)) return unavailableOrLastGood(path, options, 502);
      const stale = response.headers.get("X-Public-Cache") === "stale"
        || /(?:^|,)\s*110\b/.test(response.headers.get("Warning") ?? "");
      const ageHeader = response.headers.get("Age");
      const age = ageHeader !== null && /^\d+(?:\.\d+)?$/.test(ageHeader) ? Number(ageHeader) : null;
      const now = Date.now();
      const previous = lastGood.get(path);
      let storedAt = age !== null && Number.isFinite(age) ? now - age * 1_000
        : stale ? previous?.storedAt : now;
      if (stale && previous && storedAt !== undefined) storedAt = Math.min(previous.storedAt, storedAt);
      if (storedAt !== undefined) {
        rememberLastGood(path, data, storedAt);
      }
      return {
        state: "ok",
        status: response.status,
        data,
        freshness: stale ? "stale" : "fresh",
        ...(storedAt === undefined ? {} : { cacheAgeSeconds: Math.max(0, (now - storedAt) / 1_000) }),
      };
    } catch {
      return unavailableOrLastGood(path, options, response.status);
    }
  } catch {
    return unavailableOrLastGood(path, options, null);
  } finally {
    clearTimeout(timeout);
  }
}

export async function publicApiFetch<T>(
  path: string,
  options: PublicFetchOptions = {},
): Promise<T> {
  const result = await publicApiFetchResult<T>(path, options);
  if (result.state === "ok") {
    return result.data;
  }
  throw new Error(
    result.state === "not-found"
      ? "public gateway returned 404"
      : `public gateway unavailable${result.status ? ` (${result.status})` : ""}`,
  );
}

export async function publicApiFetchOrNull<T>(
  path: string,
  options: PublicFetchOptions = {},
): Promise<T | null> {
  const result = await publicApiFetchResult<T>(path, options);
  return result.state === "ok" ? result.data : null;
}
