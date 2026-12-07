"use client";

import { CheckIcon, XLogoIcon } from "@phosphor-icons/react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { rewardPostIntent } from "@/app/rewards/community-rewards";
import { EntityAvatar } from "@/components/entity-avatar";
import { ProviderMark, StateMessage } from "@/components/product-ui/product-ui";
import { textValue, type JsonObject } from "@/lib/contracts";
import { signInWithX, signOutParticipant } from "@/lib/participant-auth-client";
import type { ParticipantView, PostClaim } from "@/lib/participant-contract";

import { ParticipantActivityPanel } from "./participant-activity";
import { ParticipantEpochBlock } from "./participant-epoch-clock";
import { ParticipantPayoutPanel, type SavePayoutAddress } from "./participant-payout-panel";
import { ParticipantPostComposer, type SubmitPostClaim } from "./participant-post-composer";
import {
  isSimulationProgram,
  participantSteps,
  programCashtag,
  programToken,
  solAmount,
  solText,
  splitParticipantActivity,
  type ParticipantIdentityV2,
  type ParticipantStep,
} from "./participant-v2-model";
import type { SignInNotice } from "./sign-in-notices";
import styles from "./participant-page-v2.module.css";

/**
 * Participant page v2: a design-system study for `/me`, rendered today only
 * by `/design-system/participant-profile/v2`. The states mirror
 * `ParticipantPageState` in `app/me`; the closed and refusal states also take
 * the public `/rewards` payload (`program`) for the review clock. Signed out
 * shows one compact sign-in card: `/rewards` is public and already carries the
 * program, its steps and the running epoch. Actions default to the real
 * sign-in helpers and to "unavailable" answers, so a caller passes the `/me`
 * server actions or fixture handlers explicitly.
 */
export type ParticipantPageV2State =
  | { kind: "participant"; view: ParticipantView }
  | { kind: "signed-out"; sessionEnded?: boolean }
  | { kind: "closed"; identity: ParticipantIdentityV2 | null; program: JsonObject | null }
  | { kind: "not-admitted"; identity: ParticipantIdentityV2 | null; program: JsonObject | null }
  | { kind: "unavailable"; identity: ParticipantIdentityV2 | null };

export type ParticipantPageV2Actions = {
  /** Called after a settled submission, e.g. to refresh the server view. */
  onClaimSettled?: (claim: PostClaim) => void;
  savePayoutAddress?: SavePayoutAddress;
  /** Starts the X sign-in; resolves false when it could not start. */
  signIn?: () => Promise<boolean>;
  signOut?: () => void;
  submitPostClaim?: SubmitPostClaim;
};

const PAYOUT_FIELD_ID = "participant-payout-address";
const POST_LINK_ID = "participant-post-link";

export function ParticipantPageV2({
  actions = {},
  notice = null,
  onEpochElapsed,
  postStageTimingsMs,
  showRewardsLink = true,
  state,
}: {
  actions?: ParticipantPageV2Actions;
  notice?: SignInNotice | null;
  /** The running epoch reached zero; a caller with a live projection fetches the next one. */
  onEpochElapsed?: () => void;
  postStageTimingsMs?: readonly [number, number];
  /** The "How rewards work" button on the compact sign-in, closed and refusal cards; a page that is not about Rewards hides it. */
  showRewardsLink?: boolean;
  state: ParticipantPageV2State;
}) {
  const signIn = actions.signIn ?? (() => signInWithX());
  const signOut = actions.signOut ?? (() => void signOutParticipant());

  if (state.kind === "participant") {
    return (
      <ParticipantDashboard
        onClaimSettled={actions.onClaimSettled}
        onEpochElapsed={onEpochElapsed}
        postStageTimingsMs={postStageTimingsMs}
        save={actions.savePayoutAddress ?? (async () => ({ status: "save_unavailable" }))}
        signIn={signIn}
        signOut={signOut}
        submit={actions.submitPostClaim ?? (async () => ({ status: "post_submission_unavailable" }))}
        view={state.view}
      />
    );
  }
  if (state.kind === "signed-out") {
    return <SignInCard notice={notice} sessionEnded={state.sessionEnded === true} showRewardsLink={showRewardsLink} signIn={signIn} />;
  }
  if (state.kind === "closed" && !state.identity) {
    return <EntryPanel notice={notice} showRewardsLink={showRewardsLink} />;
  }
  return <RefusalPanel identity={state.identity} kind={state.kind} notice={notice} showRewardsLink={showRewardsLink} signOut={signOut} />;
}

function ParticipantDashboard({
  onClaimSettled,
  onEpochElapsed,
  postStageTimingsMs,
  save,
  signIn,
  signOut,
  submit,
  view,
}: {
  onClaimSettled?: (claim: PostClaim) => void;
  onEpochElapsed?: () => void;
  postStageTimingsMs?: readonly [number, number];
  save: SavePayoutAddress;
  signIn: () => Promise<boolean>;
  signOut: () => void;
  submit: SubmitPostClaim;
  view: ParticipantView;
}) {
  const [payoutAddress, setPayoutAddress] = useState<string | null>(view.payoutAddress?.address ?? null);
  const [sessionClaims, setSessionClaims] = useState<PostClaim[]>([]);
  const [signingOut, setSigningOut] = useState(false);
  const rewards = view.rewards;
  const claims = useMemo(() => mergeClaims(sessionClaims, view.postClaims), [sessionClaims, view.postClaims]);
  const activity = useMemo(() => splitParticipantActivity(rewards, claims), [rewards, claims]);
  const cashtag = programCashtag(rewards);
  const token = programToken(rewards);
  const intentHref = rewardPostIntent(token.ticker, token.mint);
  const simulation = isSimulationProgram(rewards);
  const availability = textValue(rewards.availability);
  const online = availability === "available" || availability === "observer_available";
  const steps = participantSteps({ cashtag, claims, payoutAddress, view });
  const personalCount = activity.current.length + activity.currentClaims.filter((claim) => claim.status === "received").length;

  return (
    <div className={styles.page} data-participant-state="participant">
      <section className={styles.field}>
        <div className={styles.layout}>
          <div className={styles.rail}>
            <IdentityCell
              className={styles.slotIdentity}
              identity={view.identity}
              onSignOut={() => {
                setSigningOut(true);
                signOut();
              }}
              signingOut={signingOut}
            />
            <ParticipantEpochBlock className={styles.slotEpoch} onElapsed={onEpochElapsed} personalCount={personalCount} program={rewards} />
          </div>

          <div className={styles.main}>
            {/* Balance and payout address lead the page: the figures a participant comes for. */}
            <section aria-labelledby="participant-page-title" className={`${styles.cell} ${styles.slotRewards}`}>
              <header className={`${styles.cellHeader} ${styles.rewardsHead}`}>
                <h1 id="participant-page-title">Your rewards</h1>
                <Link className={styles.control} href="/rewards">How rewards work</Link>
              </header>
              <BalanceTiles simulation={simulation} summary={view.summary} />
              <ParticipantPayoutPanel
                address={payoutAddress}
                canSubmit={view.canSubmitAddress}
                fieldId={PAYOUT_FIELD_ID}
                hold={view.payoutAddressHold}
                onReauth={() => void signIn()}
                onSaved={setPayoutAddress}
                pending={view.pendingPayoutAddress}
                reserveLamports={view.summary.reserveLamports}
                save={save}
              />
            </section>

            <NextSteps
              canAddAddress={view.canSubmitAddress}
              canSubmitPost={view.canSubmitPost}
              className={styles.slotSteps}
              intentHref={intentHref}
              steps={steps}
            />

            <section aria-labelledby="participant-submit-title" className={`${styles.cell} ${styles.slotSubmit}`}>
              <header className={styles.cellHeader}>
                <div>
                  <span className={styles.eyebrow}>X posts</span>
                  <h2 id="participant-submit-title">Submit a post</h2>
                </div>
              </header>
              {view.canSubmitPost ? (
                <ParticipantPostComposer
                  cashtag={cashtag}
                  handle={view.identity.handle}
                  inputId={POST_LINK_ID}
                  intentHref={intentHref}
                  onClaim={(claim) => {
                    setSessionClaims((current) => [claim, ...current.filter((item) => item.requestId !== claim.requestId)]);
                    onClaimSettled?.(claim);
                  }}
                  onReauth={() => void signIn()}
                  stageTimingsMs={postStageTimingsMs}
                  submit={submit}
                />
              ) : (
                <p className={styles.pausedNote}>Submitting posts from this page is paused right now.</p>
              )}
            </section>

            <ParticipantActivityPanel
              activity={activity}
              cashtag={cashtag}
              className={styles.slotActivity}
              intentHref={intentHref}
              onPasteLink={view.canSubmitPost ? () => focusField(POST_LINK_ID) : undefined}
              online={online}
            />
          </div>
        </div>
      </section>
    </div>
  );
}

function IdentityCell({
  className,
  identity,
  onSignOut,
  signingOut,
}: {
  className?: string;
  identity: ParticipantIdentityV2;
  onSignOut: () => void;
  signingOut: boolean;
}) {
  return (
    <section aria-label="Signed-in account" className={`${styles.cell} ${styles.identity} ${className ?? ""}`.trim()}>
      <EntityAvatar
        className={styles.identityAvatar}
        imageUrl={identity.avatarUrl}
        label={identity.handle.slice(0, 2).toUpperCase()}
        loading="eager"
        seed={`account:${identity.handle}`}
        shape="circle"
      />
      <div className={styles.identityName}>
        <strong>{identity.displayName}</strong>
        <span>@{identity.handle}</span>
      </div>
      <div className={styles.identityFoot}>
        <span className={styles.signedWith}><XLogoIcon aria-hidden="true" size={12} />Signed in with X</span>
        <button className={styles.textAction} disabled={signingOut} onClick={onSignOut} type="button">
          {signingOut ? "Signing out" : "Sign out"}
        </button>
      </div>
    </section>
  );
}

function BalanceTiles({
  className,
  simulation,
  summary,
}: {
  className?: string;
  simulation: boolean;
  summary: ParticipantView["summary"];
}) {
  const empty = summary.reserveLamports === 0 && summary.paidLamports === 0 && summary.countedPosts === 0;
  return (
    <section aria-label="Balance" className={`${styles.balance} ${className ?? ""}`.trim()}>
      <dl className={styles.tiles}>
        <div className={`${styles.tile} ${styles.tileLead}`}>
          <dt>
            <span>Reserve</span>
            {simulation ? <em className={styles.simChip} title="The program runs in simulation mode. No real SOL moves yet.">simulated</em> : null}
          </dt>
          <dd className={styles.tileValue} data-empty={summary.reserveLamports === 0 || undefined}>{solAmount(summary.reserveLamports)}<small>SOL</small></dd>
          <dd className={styles.tileNote}>unpaid</dd>
        </div>
        <div className={styles.tile}>
          <dt><span>Paid out</span></dt>
          <dd className={styles.tileValue} data-empty={summary.paidLamports === 0 || undefined} data-tone={summary.paidLamports > 0 ? "positive" : undefined}>{solText(summary.paidLamports)}</dd>
          <dd className={styles.tileNote}>lifetime</dd>
        </div>
        <div className={styles.tile}>
          <dt><span>Counted posts</span></dt>
          <dd className={styles.tileValue} data-empty={summary.countedPosts === 0 || undefined}>{new Intl.NumberFormat("en-US").format(summary.countedPosts)}</dd>
          <dd className={styles.tileNote}>this program</dd>
        </div>
      </dl>
      {empty ? <p className={styles.balanceHint}>Your balance starts with your first counted post.</p> : null}
      {simulation ? <p className={styles.observation}>Simulation mode · no real payment is sent</p> : null}
    </section>
  );
}

/** The onboarding checklist, as its own cell under the rewards card. Once every step is done it disappears. */
function NextSteps({
  canAddAddress,
  canSubmitPost,
  className,
  intentHref,
  steps,
}: {
  canAddAddress: boolean;
  canSubmitPost: boolean;
  className?: string;
  intentHref: string | null;
  steps: ParticipantStep[];
}) {
  const currentIndex = steps.findIndex((step) => !step.done);
  if (currentIndex === -1) return null;
  const done = steps.filter((step) => step.done).length;
  return (
    <section aria-label="Next steps" className={`${styles.cell} ${className ?? ""}`.trim()}>
      <div className={styles.steps}>
        <div className={styles.stepsHead}>
          <span className={styles.eyebrow}>Next steps</span>
          <small>{done} of {steps.length} done</small>
        </div>
        <ol className={styles.stepList}>
          {steps.map((step, index) => (
            <li className={styles.step} data-current={index === currentIndex || undefined} data-done={step.done || undefined} key={step.id}>
              <span aria-hidden="true" className={styles.stepMark}>
                {step.done ? <CheckIcon size={14} weight="bold" /> : String(index + 1).padStart(2, "0")}
              </span>
              <div className={styles.stepCopy}>
                <strong>{step.title}{step.done ? <span className={styles.visuallyHidden}> (done)</span> : null}</strong>
                <p>{step.detail}</p>
              </div>
              {step.done
                ? <span aria-hidden="true" className={styles.stepDone}>Done</span>
                : <StepAction canAddAddress={canAddAddress} canSubmitPost={canSubmitPost} intentHref={intentHref} step={step} />}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function StepAction({
  canAddAddress,
  canSubmitPost,
  intentHref,
  step,
}: {
  canAddAddress: boolean;
  canSubmitPost: boolean;
  intentHref: string | null;
  step: ParticipantStep;
}) {
  if (step.id === "address") {
    return canAddAddress
      ? <button className={styles.control} onClick={() => focusField(PAYOUT_FIELD_ID)} type="button">Add address</button>
      : <span className={styles.stepDone}>Paused</span>;
  }
  if (step.id === "post") {
    return intentHref
      ? <a className={styles.control} href={intentHref} rel="noreferrer" target="_blank" title="Opens X with a draft. Nothing is posted for you.">Write a post</a>
      : <span aria-disabled="true" className={styles.control}>Write a post</span>;
  }
  return canSubmitPost
    ? <button className={styles.control} onClick={() => focusField(POST_LINK_ID)} type="button">Paste link</button>
    : <span className={styles.stepDone}>Paused</span>;
}

/**
 * Signed out: one compact card that leads to the personal page. The program,
 * its steps and the running epoch stay on the public `/rewards`, so nothing
 * here repeats them. A session that ended replaces the lead line, as v1 does.
 */
function SignInCard({
  notice,
  sessionEnded,
  showRewardsLink,
  signIn,
}: {
  notice: SignInNotice | null;
  sessionEnded: boolean;
  showRewardsLink: boolean;
  signIn: () => Promise<boolean>;
}) {
  const [startState, setStartState] = useState<"idle" | "starting" | "failed">("idle");

  async function handleSignIn() {
    setStartState("starting");
    // On success the browser leaves for x.com, so only a failure comes back here.
    if (!(await signIn())) setStartState("failed");
  }

  return (
    <div className={styles.page} data-participant-state="signed-out">
      {notice ? <StateMessage body={notice.body} title={notice.title} tone={notice.tone} /> : null}
      <section aria-labelledby="participant-entry-title" className={styles.field}>
        <div className={`${styles.entry} ${styles.entryCompact}`}>
          <div>
            <h1 className={styles.entryTitle} id="participant-entry-title">Your rewards page</h1>
            <p className={styles.entryLead}>
              {sessionEnded
                ? "Your session ended. Sign in again to see your rewards."
                : "Sign in with X to see your posts, reserve and payout address."}
            </p>
          </div>
          <div className={styles.entryActions}>
            <button className={styles.primaryControl} disabled={startState === "starting"} onClick={() => void handleSignIn()} type="button">
              <ProviderMark provider="x" />
              <span>Sign in with X</span>
            </button>
            {startState === "failed" ? <p className={styles.entryFailure} role="status">Sign-in didn&apos;t start. Try again in a moment.</p> : null}
            <p className={styles.entryNote}>
              Signing in with X only confirms your account.<br />
              By signing in you accept the <Link href="/terms">Terms</Link> · <Link href="/privacy">Privacy</Link>
            </p>
          </div>
          {showRewardsLink ? <Link className={styles.control} href="/rewards">How rewards work</Link> : null}
        </div>
      </section>
    </div>
  );
}

/**
 * Sign-in switched off and no session: the same compact card as signed out.
 * The program, its steps and the running epoch stay on the public `/rewards`.
 */
function EntryPanel({ notice, showRewardsLink }: { notice: SignInNotice | null; showRewardsLink: boolean }) {
  return (
    <div className={styles.page} data-participant-state="closed">
      {notice ? <StateMessage body={notice.body} title={notice.title} tone={notice.tone} /> : null}
      <section aria-labelledby="participant-entry-title" className={styles.field}>
        <div className={`${styles.entry} ${styles.entryCompact}`}>
          <div>
            <h1 className={styles.entryTitle} id="participant-entry-title">Your rewards page</h1>
            <p className={styles.entryLead}>Sign-in isn&apos;t open yet. Check back soon.</p>
          </div>
          {showRewardsLink ? <Link className={styles.control} href="/rewards">How rewards work</Link> : null}
        </div>
      </section>
    </div>
  );
}

/** A session that cannot open the page (closed, not admitted, unavailable): one compact card. */
function RefusalPanel({
  identity,
  kind,
  notice,
  showRewardsLink,
  signOut,
}: {
  identity: ParticipantIdentityV2 | null;
  kind: "closed" | "not-admitted" | "unavailable";
  notice: SignInNotice | null;
  showRewardsLink: boolean;
  signOut: () => void;
}) {
  const [signingOut, setSigningOut] = useState(false);
  const copy = kind === "not-admitted"
    ? { body: "This X account isn't part of the reward program yet.", title: "This account can't sign in yet", tone: "neutral" as const }
    : kind === "closed"
      ? { body: "Rewards sign-in isn't open right now. Check back soon.", title: "Sign-in isn't open yet", tone: "neutral" as const }
      : { body: "Try again in a few minutes.", title: identity ? "Your rewards can't be loaded right now" : "Sign-in is unavailable right now", tone: "warning" as const };

  return (
    <div className={styles.page} data-participant-state={kind}>
      {notice ? <StateMessage body={notice.body} title={notice.title} tone={notice.tone} /> : null}
      <section aria-labelledby="participant-refusal-title" className={styles.field}>
        <div className={`${styles.entry} ${styles.entryCompact}`}>
          <h1 className={styles.entryTitle} id="participant-refusal-title">Your rewards page</h1>
          {identity ? (
            <IdentityCell
              identity={identity}
              onSignOut={() => {
                setSigningOut(true);
                signOut();
              }}
              signingOut={signingOut}
            />
          ) : null}
          <StateMessage body={copy.body} title={copy.title} tone={copy.tone} />
          {showRewardsLink ? <Link className={styles.control} href="/rewards">How rewards work</Link> : null}
        </div>
      </section>
    </div>
  );
}

/** Newest first, one row per request id; this session's answers replace the server's copy. */
function mergeClaims(sessionClaims: PostClaim[], serverClaims: PostClaim[]): PostClaim[] {
  const seen = new Set(sessionClaims.map((claim) => claim.requestId));
  return [...sessionClaims, ...serverClaims.filter((claim) => !seen.has(claim.requestId))].slice(0, 20);
}

/** Brings a field of the page into view and focuses it (step actions and empty states). */
function focusField(id: string) {
  const element = document.getElementById(id);
  if (!element) return;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  element.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
  element.focus({ preventScroll: true });
}
