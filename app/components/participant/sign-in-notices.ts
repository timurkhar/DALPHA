export type SignInNotice = { body: string; title: string; tone: "neutral" | "warning" | "negative" };

/** `?error=` from the X sign-in return. Codes stay in the URL; only this copy is shown. */
export const SIGN_IN_NOTICES: Record<string, SignInNotice> = {
  access_denied: {
    body: "The X sign-in was cancelled, so you're still signed out.",
    title: "Sign-in cancelled",
    tone: "neutral",
  },
  participant_access_closed: {
    body: "Participant sign-in isn't turned on yet. Check back later.",
    title: "Sign-in isn't open yet",
    tone: "neutral",
  },
  participant_admission_unavailable: {
    body: "We couldn't check your account right now. Try again in a few minutes.",
    title: "Sign-in didn't finish",
    tone: "warning",
  },
  participant_not_admitted: {
    body: "This X account isn't part of the reward program yet.",
    title: "This account can't sign in yet",
    tone: "negative",
  },
};

export const SIGN_IN_INTERRUPTED: SignInNotice = {
  body: "Something interrupted the X sign-in. Try again.",
  title: "Sign-in didn't finish",
  tone: "warning",
};

/** The notice for a sign-in return, or null when there is no error code. */
export function signInNotice(errorCode: string | undefined): SignInNotice | null {
  if (!errorCode) return null;
  return SIGN_IN_NOTICES[errorCode] ?? SIGN_IN_INTERRUPTED;
}
