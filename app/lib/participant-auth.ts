import "server-only";

import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import type { TwitterOption, TwitterProfile } from "better-auth/social-providers";
import { Pool } from "pg";

import { readParticipantAdmission } from "@/lib/participant-api";
import type { SignInRefusalCode } from "@/lib/participant-contract";

/**
 * Participant sign-in with X (Better Auth), per
 * docs/decisions/2026-09-27-participant-sign-in-and-web-payout-address.md.
 *
 * Users, sessions, linked accounts and OAuth state live in the Postgres schema
 * `participant_auth`, created by the backend migration; Better Auth's own
 * `migrate` never runs. The instance is built lazily so a build or a
 * deployment without the participant configuration keeps working: every
 * caller treats `null` as "sign-in unavailable".
 */

export const PARTICIPANT_AUTH_BASE_PATH = "/api/participant-auth";
export const PARTICIPANT_AUTH_SCHEMA = "participant_auth";
const PARTICIPANT_EMAIL_DOMAIN = "participants.dalpha.invalid";
const PARTICIPANT_EMAIL_PATTERN = /^(\d{1,24})@participants\.dalpha\.invalid$/;
const X_PROFILE_URL = "https://api.x.com/2/users/me?user.fields=profile_image_url";

/**
 * Only sign-in, the X callback, get-session, sign-out and the error/ok pages
 * are reachable over HTTP. The browser therefore never obtains the X access
 * token, and cannot rewrite its own user row. Server code calls `auth.api.*`
 * directly and is not affected by this list.
 */
const HTTP_DISABLED_PATHS = [
  "/account-info",
  "/change-email",
  "/change-password",
  "/delete-user",
  "/delete-user/callback",
  "/get-access-token",
  "/link-social",
  "/list-accounts",
  "/list-sessions",
  "/refresh-token",
  "/request-password-reset",
  "/reset-password",
  "/revoke-other-sessions",
  "/revoke-session",
  "/revoke-sessions",
  "/send-verification-email",
  "/sign-in/email",
  "/sign-up/email",
  "/unlink-account",
  "/update-session",
  "/update-user",
  "/verify-email",
  "/verify-password",
];

const PUBLIC_ORIGINS = ["https://preview.dalpha.example", "https://dalpha.example", "https://www.dalpha.example"];
const LOCAL_ORIGIN = "http://localhost:3100";

type ParticipantAuthConfig = {
  baseURL: string;
  databaseUrl: string;
  secret: string;
  xClientId: string;
  xClientSecret: string;
};

function readParticipantAuthConfig(): ParticipantAuthConfig | null {
  const config = {
    baseURL: (process.env.PARTICIPANT_AUTH_BASE_URL ?? "").trim().replace(/\/$/, ""),
    databaseUrl: (process.env.PARTICIPANT_AUTH_DATABASE_URL ?? "").trim(),
    secret: (process.env.PARTICIPANT_AUTH_SECRET ?? "").trim(),
    xClientId: (process.env.X_OAUTH2_CLIENT_ID ?? "").trim(),
    xClientSecret: (process.env.X_OAUTH2_CLIENT_SECRET ?? "").trim(),
  };
  return Object.values(config).every(Boolean) ? config : null;
}

/** The fields Better Auth stores for a participant. The email is a placeholder carrying the X id. */
function mapXProfileToUser(profile: TwitterProfile) {
  return {
    email: `${profile.data.id}@${PARTICIPANT_EMAIL_DOMAIN}`,
    image: profile.data.profile_image_url,
    name: profile.data.name,
    xUsername: profile.data.username,
  };
}

/**
 * One X call per sign-in. The provider's default reader makes a second call
 * for `confirmed_email`, a field that needs the `users.email` scope we do not
 * request, so it could only fail.
 */
const readXUserInfo: NonNullable<TwitterOption["getUserInfo"]> = async (token) => {
  if (!token.accessToken) return null;
  try {
    const response = await fetch(X_PROFILE_URL, {
      cache: "no-store",
      headers: { Authorization: `Bearer ${token.accessToken}` },
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) return null;
    const profile = await response.json() as TwitterProfile;
    if (!profile?.data?.id) return null;
    return { data: profile, user: { emailVerified: false, id: profile.data.id, ...mapXProfileToUser(profile) } };
  } catch {
    return null;
  }
};

function refuseSignIn(code: SignInRefusalCode, status: "FORBIDDEN" | "SERVICE_UNAVAILABLE"): never {
  // The OAuth callback turns this message into `?error=<code>` on the error callback URL.
  throw APIError.from(status, { code: code.toUpperCase(), message: code });
}

/**
 * Runs inside the user-creation transaction, before the first row is written:
 * a refused account leaves no rows. Anything short of `admitted: true`,
 * including an unreachable read API, refuses.
 */
async function admitNewParticipant(user: { email?: string | null }) {
  const xUserId = PARTICIPANT_EMAIL_PATTERN.exec((user.email ?? "").toLowerCase())?.[1];
  if (!xUserId) refuseSignIn("participant_not_admitted", "FORBIDDEN");
  const admission = await readParticipantAdmission(xUserId);
  if (!admission) refuseSignIn("participant_admission_unavailable", "SERVICE_UNAVAILABLE");
  if (admission.mode === "off") refuseSignIn("participant_access_closed", "FORBIDDEN");
  if (admission.admitted !== true) refuseSignIn("participant_not_admitted", "FORBIDDEN");
}

function createParticipantAuth(config: ParticipantAuthConfig) {
  return betterAuth({
    appName: "DALPHA",
    baseURL: config.baseURL,
    basePath: PARTICIPANT_AUTH_BASE_PATH,
    secret: config.secret,
    database: new Pool({
      application_name: "dalpha-public-participant-auth",
      connectionString: config.databaseUrl,
      connectionTimeoutMillis: 5_000,
      idleTimeoutMillis: 30_000,
      max: 4,
      // Better Auth resolves its tables through search_path; the role default is the same schema.
      options: `-c search_path=${PARTICIPANT_AUTH_SCHEMA}`,
    }),
    trustedOrigins: process.env.NODE_ENV === "production" ? PUBLIC_ORIGINS : [...PUBLIC_ORIGINS, LOCAL_ORIGIN],
    socialProviders: {
      twitter: {
        clientId: config.xClientId,
        clientSecret: config.xClientSecret,
        disableDefaultScope: true,
        getUserInfo: readXUserInfo,
        mapProfileToUser: mapXProfileToUser,
        overrideUserInfoOnSignIn: true,
        scope: ["tweet.read", "users.read"],
      },
    },
    user: {
      additionalFields: {
        // Filled only from the X profile: /update-user and /sign-up/email are not reachable over HTTP.
        xUsername: { required: false, type: "string" },
      },
    },
    account: {
      accountLinking: { disableImplicitLinking: true },
      encryptOAuthTokens: true,
    },
    session: {
      cookieCache: { enabled: true, maxAge: 5 * 60 },
      expiresIn: 7 * 24 * 60 * 60,
    },
    advanced: { cookiePrefix: "dalpha-participant" },
    rateLimit: { enabled: true },
    telemetry: { enabled: false },
    disabledPaths: HTTP_DISABLED_PATHS,
    databaseHooks: {
      user: { create: { before: admitNewParticipant } },
    },
    // Must stay last: lets server actions write the cookies Better Auth sets.
    plugins: [nextCookies()],
  });
}

export type ParticipantAuth = ReturnType<typeof createParticipantAuth>;
export type ParticipantSession = NonNullable<Awaited<ReturnType<ParticipantAuth["api"]["getSession"]>>>;

// One instance (and one pool) per process, also across development reloads.
const authHolder = globalThis as typeof globalThis & {
  __dalphaParticipantAuth?: { key: string; auth: ParticipantAuth };
};

export function getParticipantAuth(): ParticipantAuth | null {
  const config = readParticipantAuthConfig();
  if (!config) return null;
  const key = `${config.baseURL}\n${config.databaseUrl}\n${config.xClientId}`;
  const existing = authHolder.__dalphaParticipantAuth;
  if (existing?.key === key) return existing.auth;
  const auth = createParticipantAuth(config);
  authHolder.__dalphaParticipantAuth = { auth, key };
  return auth;
}

/** The current participant session, or null when signed out, unconfigured or unreadable. */
export async function readParticipantSession(requestHeaders: Headers): Promise<ParticipantSession | null> {
  const auth = getParticipantAuth();
  if (!auth) return null;
  try {
    return await auth.api.getSession({ headers: requestHeaders });
  } catch {
    return null;
  }
}
