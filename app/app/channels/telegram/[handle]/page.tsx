import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { EntityAvatar } from "@/components/entity-avatar";
import { PlainSocialPostCard } from "@/components/product-ui/measured-signal-card";
import { ActionLink } from "@/components/product-ui/product-ui";
import { ResearchBrowserTime } from "@/components/research-browser-time";
import { publicApiFetchResult } from "@/lib/api";
import { arrayValue, numberValue, objectValue, textValue, type JsonObject } from "@/lib/contracts";

import styles from "./channel.module.css";

export const revalidate = 20;

export async function generateMetadata({ params }: { params: Promise<{ handle: string }> }): Promise<Metadata> {
  const handle = decodeURIComponent((await params).handle).replace(/^@/, "").slice(0, 32);
  return { title: handle ? `@${handle} · Telegram channel` : "Telegram channel" };
}

export default async function TelegramChannelPage({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const handle = decodeURIComponent((await params).handle).replace(/^@/, "").trim();
  const requestedPage = positivePage((await searchParams).page);
  if (!/^[A-Za-z0-9_]{5,32}$/.test(handle)) notFound();
  const result = await publicApiFetchResult<JsonObject>(
    `/api/public/v1/telegram/channels/${encodeURIComponent(handle)}?page=${requestedPage}&pageSize=20`,
    { revalidateSeconds: 20, timeoutMs: 10_000 },
  );
  if (result.state === "not-found") notFound();
  const unavailable = result.state === "unavailable";
  const payload = result.state === "ok" ? result.data : {};
  const channel = objectValue(payload.channel);
  const username = textValue(channel.username, handle);
  const title = textValue(channel.title, `@${username}`);
  const sourceUrl = textValue(channel.sourceUrl, `https://t.me/${username}`);
  const posts = arrayValue(payload.posts).map(objectValue);
  const linkedX = Array.isArray(channel.linkedXAccounts)
    ? channel.linkedXAccounts.map((item) => textValue(item)).filter(Boolean)
    : [];
  const pagination = objectValue(payload.pagination);
  const page = numberValue(pagination.page) ?? requestedPage;
  const totalPages = numberValue(pagination.totalPages) ?? 1;
  const totalPosts = numberValue(pagination.totalItems) ?? posts.length;
  const callCount = posts.reduce((count, post) => count + arrayValue(post.calls).length, 0);

  return (
    <div className={`page-content ${styles.page}`}>
      <Link className={`link-pill muted report-back-link ${styles.backLink}`} href="/feed">Back to Feed</Link>
      <div className={styles.workspace}>
        <header className={styles.hero}>
          <EntityAvatar
            alt=""
            className={styles.avatar}
            label={username.slice(0, 2).toUpperCase()}
            seed={`telegram:${username}`}
            shape="circle"
          />
          <div className={styles.heroText}>
            <span className={styles.eyebrow}>Verified public Telegram channel</span>
            <h1>{title}</h1>
            <p>@{username} · Posts and calls from this channel.</p>
            <div className={styles.links}>
              <ActionLink href={sourceUrl} kind="source" provider="telegram">Open Telegram</ActionLink>
              {linkedX.map((account) => (
                <Link href={`/accounts/${encodeURIComponent(account)}`} key={account}>Verified X: @{account}</Link>
              ))}
            </div>
          </div>
        </header>

        {unavailable ? (
          <section className={styles.empty} role="status">
            <strong>Channel posts are temporarily unavailable.</strong>
            <p>Please try again later.</p>
          </section>
        ) : (
          <>
            <div aria-label="Channel coverage" className={styles.metrics}>
              <div><small>Posts</small><strong>{totalPosts}</strong></div>
              <div><small>Calls on this page</small><strong>{callCount}</strong></div>
              <div><small>Verified X links</small><strong>{linkedX.length}</strong></div>
              <div><small>Data as of</small><strong>{textValue(payload.dataAsOf) ? <ResearchBrowserTime value={textValue(payload.dataAsOf)} /> : "Awaiting posts"}</strong></div>
            </div>

            <section aria-label="Telegram channel posts" className={styles.timeline}>
              <header className={styles.sectionHead}>
                <div><span>Posts</span><h2>Posts from @{username}</h2></div>
              </header>
              {posts.length ? posts.map((post) => {
                const calls = arrayValue(post.calls).map(objectValue);
                const messageId = numberValue(post.messageId) ?? 0;
                const publishedAt = textValue(post.publishedAt);
                return (
                  <article className={styles.post} key={messageId}>
                    <PlainSocialPostCard
                      actions={<ActionLink href={textValue(post.sourceUrl)} kind="source" provider="telegram">Telegram post</ActionLink>}
                      authorHref={`/channels/telegram/${encodeURIComponent(username)}`}
                      contentLabel={calls.length ? "Exact-token post" : "Original post"}
                      dateTime={publishedAt}
                      displayName={title}
                      handle={username}
                      mobileLayout="compact"
                      platform="Telegram"
                      text={textValue(post.text) || "Media post · text unavailable"}
                      timestamp={formatUtcTimestamp(publishedAt)}
                    />
                    {calls.length ? (
                      <div className={styles.calls}>
                        {calls.map((call) => {
                          const mint = textValue(call.mint);
                          const ticker = textValue(call.ticker);
                          const peak = numberValue(call.peakMultiple);
                          return (
                            <Link href={`/tokens/${encodeURIComponent(mint)}`} key={textValue(call.touchKey)}>
                              <span>{ticker ? `$${ticker}` : textValue(call.name, "Exact token")}</span>
                              <small>{textValue(call.role) === "first_actionable" ? "First call" : "Mention"} · {peak === null ? "Measurement pending" : `Peak ${peak.toFixed(2)}×`}</small>
                            </Link>
                          );
                        })}
                      </div>
                    ) : null}
                  </article>
                );
              }) : (
                <div className={styles.empty}><strong>No posts available yet.</strong></div>
              )}
            </section>
            {totalPages > 1 ? (
              <nav aria-label="Channel post pages" className={styles.pagination}>
                {page > 1 ? <Link className="link-pill" href={`?page=${page - 1}`}>Newer</Link> : <span />}
                <span>{page} / {totalPages}</span>
                {page < totalPages ? <Link className="link-pill" href={`?page=${page + 1}`}>Older</Link> : <span />}
              </nav>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}

function positivePage(value?: string): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 10_000 ? parsed : 1;
}

function formatUtcTimestamp(value: string): string {
  const instant = new Date(value);
  if (!Number.isFinite(instant.getTime())) return "Time unavailable";
  return `${new Intl.DateTimeFormat("en-US", {
    month: "short", day: "numeric", year: "numeric",
    hour: "2-digit", minute: "2-digit", timeZone: "UTC",
  }).format(instant)} UTC`;
}
