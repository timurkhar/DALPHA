"use client";

import { CheckIcon, XLogoIcon } from "@phosphor-icons/react";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { ProviderMark } from "@/components/product-ui/product-ui";
import { isPostUrlShapeValid, type PostClaim, type PostClaimSubmitResult } from "@/lib/participant-contract";

import { newRequestId, postResultCopy } from "./participant-v2-model";
import styles from "./participant-page-v2.module.css";

export type SubmitPostClaim = (input: { requestId: string; url: string }) => Promise<PostClaimSubmitResult>;

const STAGES = ["Fetching your post", "Checking it", "Adding to the epoch"] as const;
const DEFAULT_STAGE_TIMINGS_MS: readonly [number, number] = [5_000, 40_000];

/**
 * One composer row for an X post link: the X mark inside the field, the link,
 * `Submit` and `Create post`, which opens a prefilled X draft (the `/rewards`
 * action of that name). There is no platform choice while X is the only platform the
 * web form accepts. The request flow is the `/me` one: a link keeps its
 * request id until the answer settles, so a retry replays the stored answer
 * instead of paying for a second check.
 */
export function ParticipantPostComposer({
  cashtag,
  handle,
  inputId,
  intentHref,
  onClaim,
  onReauth,
  stageTimingsMs = DEFAULT_STAGE_TIMINGS_MS,
  submit,
}: {
  cashtag: string;
  handle: string;
  inputId: string;
  /** Prefilled X draft for the program token; null while the token is unknown. */
  intentHref: string | null;
  onClaim: (claim: PostClaim) => void;
  onReauth: () => void;
  /** When the three progress labels advance; the check itself can take up to 90 seconds. */
  stageTimingsMs?: readonly [number, number];
  submit: SubmitPostClaim;
}) {
  const [url, setUrl] = useState("");
  const [result, setResult] = useState<PostClaimSubmitResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [stage, setStage] = useState(0);
  const pending = useRef<{ requestId: string; url: string } | null>(null);
  const [firstStageMs, secondStageMs] = stageTimingsMs;

  useEffect(() => {
    if (!loading) return;
    setStage(0);
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      const elapsed = Date.now() - startedAt;
      setStage(elapsed >= secondStageMs ? 2 : elapsed >= firstStageMs ? 1 : 0);
    }, 250);
    return () => window.clearInterval(timer);
  }, [firstStageMs, loading, secondStageMs]);

  async function send() {
    const nextUrl = url.trim();
    if (!isPostUrlShapeValid(nextUrl)) {
      setResult({ status: "post_url_invalid" });
      return;
    }
    if (pending.current?.url !== nextUrl) pending.current = { requestId: newRequestId(), url: nextUrl };
    setLoading(true);
    setResult(null);
    try {
      const response = await submit({ requestId: pending.current.requestId, url: nextUrl });
      setResult(response);
      if ("claim" in response) {
        onClaim(response.claim);
        // A settled answer frees the link for a new request; a running one keeps its key for a retry.
        if (response.claim.status !== "received") pending.current = null;
        if (response.status === "accepted") setUrl("");
      } else if (response.status === "post_reload_required") {
        pending.current = null;
      }
    } catch {
      setResult({ status: "post_submission_unavailable" });
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!loading && url.trim()) void send();
  }

  const copy = result ? postResultCopy(result, { cashtag, handle }) : null;
  const statusId = `${inputId}-status`;

  return (
    <form className={styles.composer} noValidate onSubmit={handleSubmit}>
      <div className={styles.composerRow}>
        <div className={styles.composerField} data-loading={loading || undefined} data-tone={copy?.tone}>
          <XLogoIcon aria-hidden="true" size={14} />
          <input
            aria-describedby={statusId}
            aria-invalid={copy?.tone === "negative" ? "true" : undefined}
            aria-label="Link to your X post"
            autoComplete="off"
            disabled={loading}
            id={inputId}
            inputMode="url"
            onChange={(event) => {
              setUrl(event.target.value);
              if (result) setResult(null);
            }}
            placeholder="https://x.com/yourname/status/…"
            spellCheck={false}
            type="text"
            value={url}
          />
          <i aria-hidden="true" className={styles.composerRail} />
        </div>
        <button className={styles.fieldSubmit} data-busy={loading || undefined} disabled={loading || !url.trim()} type="submit">
          {loading ? <BusyDots /> : null}
          <span>{loading ? "Checking" : "Submit"}</span>
        </button>
        {intentHref ? (
          <a className={styles.control} href={intentHref} rel="noreferrer" target="_blank" title="Opens X with a draft that names the program token. Nothing is posted for you.">
            <ProviderMark provider="x" />
            <span>Create post</span>
          </a>
        ) : (
          <span aria-disabled="true" className={styles.control} title="The draft needs the program token, which isn't available right now.">
            <ProviderMark provider="x" />
            <span>Create post</span>
          </span>
        )}
      </div>
      <div className={styles.composerFoot}>
        <div aria-live="polite" className={styles.composerStatus} data-tone={loading ? undefined : copy?.tone} id={statusId} role="status">
          {loading ? (
            <>
              <span className={styles.visuallyHidden}>{STAGES[stage]}</span>
              <ol aria-hidden="true" className={styles.stages}>
                {STAGES.map((label, index) => (
                  <li data-state={index < stage ? "done" : index === stage ? "active" : "pending"} key={label}>
                    {index < stage ? <CheckIcon size={11} weight="bold" /> : <i className={styles.stageDot} />}
                    <span>{label}</span>
                  </li>
                ))}
              </ol>
            </>
          ) : copy ? (
            <>
              {copy.tone === "positive" ? <CheckIcon aria-hidden="true" size={12} weight="bold" /> : null}
              <span>{copy.text}</span>
              {copy.reauth ? (
                <button className={`${styles.control} ${styles.reauth}`} onClick={onReauth} type="button">
                  <ProviderMark provider="x" />
                  <span>Sign in with X</span>
                </button>
              ) : null}
            </>
          ) : (
            <span>Post about DALPHA on X, then paste the link here.</span>
          )}
        </div>
      </div>
      {loading ? <p className={styles.waitNote}>This can take up to a minute and a half. Keep this page open.</p> : null}
    </form>
  );
}

export function BusyDots() {
  return (
    <i aria-hidden="true" className={styles.busyDots}>
      <b />
      <b />
      <b />
    </i>
  );
}
