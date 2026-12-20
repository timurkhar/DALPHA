"use client";

import { useEffect, useState, type FormEvent } from "react";

import type { PostClaim, PostClaimSubmitResult } from "@/lib/participant-contract";

import styles from "./add-post-field.module.css";

const STEPS = ["Fetching your post", "Checking it", "Adding to the epoch"] as const;

function resultMessage(result: PostClaimSubmitResult): string {
  if (result.status === "accepted") return "Your post was added for review. You can follow it below.";
  if (result.status === "duplicate") {
    if (result.claim.status === "accepted") return "You already submitted this post. It is in your list below.";
    if (result.claim.status === "received") return "This post is still being checked. Check your list in a moment.";
    return "You already submitted this post. See its result below.";
  }
  if (result.status === "rejected") {
    switch (result.reasonCode) {
      case "post_not_found": return "We couldn't find that post on X. Check the link and try again.";
      case "post_not_authored_by_participant": return "This post belongs to a different X account. Submit a post from the account you signed in with.";
      case "post_missing_program_mention": return "This post doesn't mention the current reward program.";
      case "post_before_program_start": return "This post was published before the current reward program started.";
      case "x_fetch_unavailable": return "We couldn't fetch that post from X right now. Try again later.";
      default: return "This post wasn't added to the reward program. Check its status below.";
    }
  }
  switch (result.status) {
    case "post_submission_closed": return "Adding posts is closed right now.";
    case "post_url_invalid": return "Enter a link to an X post, such as x.com/yourname/status/123.";
    case "post_claim_rate_limited": return result.retryAfterSeconds
      ? `You've reached the submission limit. Try again in about ${Math.ceil(result.retryAfterSeconds / 60)} minutes.`
      : "You've reached the submission limit. Try again later.";
    case "post_claim_daily_budget_exhausted": return "Today's post review limit has been reached. Try again tomorrow.";
    case "participant_session_invalid": return "Your session ended. Sign in with X again before adding a post.";
    case "participant_access_closed": return "Participant sign-in is closed right now.";
    case "participant_not_admitted": return "This X account isn't part of the reward program yet.";
    case "participant_not_eligible": return "Not eligible for rewards.";
    case "payout_address_not_eligible": return "This address can't receive rewards.";
    case "post_reload_required": return "Something went wrong with this form. Reload the page and try again.";
    default: return "We couldn't check your post right now. Try again in a few minutes.";
  }
}

export function AddPostField({
  id = "add-post",
  loading = false,
  onChange,
  onSubmit,
  result = null,
  value,
}: {
  id?: string;
  loading?: boolean;
  onChange: (value: string) => void;
  onSubmit: () => void;
  result?: PostClaimSubmitResult | null;
  value: string;
}) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!loading) return;
    setStep(0);
    const start = Date.now();
    const timer = window.setInterval(() => setStep(Math.min(2, Math.floor((Date.now() - start) / 30_000))), 1000);
    return () => window.clearInterval(timer);
  }, [loading]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!loading && value.trim()) onSubmit();
  }

  const message = loading ? `${STEPS[step]}…` : result ? resultMessage(result) : "Submit a post you wrote about the current reward program.";
  const tone = result?.status === "accepted" || (result?.status === "duplicate" && result.claim.status === "accepted")
    ? "positive" : result ? "warning" : "neutral";

  return (
    <form className={styles.form} data-status={loading ? "loading" : result?.status ?? "idle"} onSubmit={submit}>
      <label className={styles.label} htmlFor={`${id}-url`}>Add post</label>
      <div className={styles.row}>
        <select aria-label="Platform" className={styles.platform} disabled={loading} defaultValue="x">
          <option value="x">X</option>
          <option disabled value="telegram">Telegram · coming soon</option>
          <option disabled value="youtube">YouTube · coming soon</option>
          <option disabled value="tiktok">TikTok · coming soon</option>
        </select>
        <input
          aria-describedby={`${id}-message`}
          aria-invalid={result?.status === "post_url_invalid" ? "true" : undefined}
          autoComplete="url"
          className={styles.input}
          disabled={loading}
          id={`${id}-url`}
          onChange={(event) => onChange(event.target.value)}
          placeholder="https://x.com/yourname/status/…"
          spellCheck={false}
          inputMode="url"
          type="text"
          value={value}
        />
        <button className={styles.submit} disabled={loading || !value.trim()} type="submit">
          {loading ? "Checking" : "Add post"}
        </button>
      </div>
      <div aria-live="polite" className={styles.message} data-tone={tone} id={`${id}-message`} role="status">
        {loading ? <span aria-hidden="true" className={styles.progress}><span style={{ width: `${(step + 1) * 33.33}%` }} /></span> : null}
        <span>{message}</span>
      </div>
      {loading ? <p className={styles.waitNote}>This can take up to 90 seconds. Keep this page open while we check your post.</p> : null}
    </form>
  );
}

function claimMessage(claim: PostClaim): string {
  if (claim.status === "accepted") return "Added for review";
  if (claim.status === "received") return "Checking your post";
  return resultMessage({ claim, reasonCode: claim.reasonCode, status: "rejected" });
}

export function SubmittedPostList({ claims }: { claims: PostClaim[] }) {
  return (
    <section aria-label="Your submitted posts" className={styles.claims}>
      <h2>Your submitted posts</h2>
      {claims.length === 0 ? <p>No posts submitted from this page yet.</p> : (
        <ul>
          {claims.map((claim) => (
            <li key={claim.requestId}>
              <a href={claim.url} rel="noopener noreferrer" target="_blank">View post on X</a>
              <span>{claimMessage(claim)}</span>
              <time dateTime={claim.createdAt}>{claim.createdAt.slice(0, 10)}</time>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
