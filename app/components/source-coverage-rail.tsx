import {
  CheckIcon,
  InstagramLogoIcon,
  SquaresFourIcon,
  TelegramLogoIcon,
  TiktokLogoIcon,
  XLogoIcon,
  YoutubeLogoIcon,
} from "@phosphor-icons/react";
import type { ReactNode } from "react";

import { ProviderMark } from "@/components/product-ui/product-ui";
import styles from "./source-coverage-rail.module.css";

const CALL_DISCLOSURE = "Opens the official app. Call-data integration is installed, but monitoring awaits activation and app-native calls are not yet eligible for DALPHA Rewards.";
const X_DRAFT_DISCLOSURE = "Opens the X composer with a prefilled draft. Nothing is published automatically.";
const X_DRAFT_UNAVAILABLE = "The X draft needs the active Reward token before it can be composed.";
const TELEGRAM_DRAFT_DISCLOSURE = "Opens Telegram sharing with a prefilled draft. Choose a chat, group or channel and confirm the post there.";
const TELEGRAM_DRAFT_UNAVAILABLE = "The Telegram draft needs the active Reward token before it can be composed.";

const sources: Array<{
  detail: string;
  icon: ReactNode;
  label: string;
  state: "integrated" | "planned";
  href?: string;
}> = [
  { detail: "Posts, replies and threads", icon: <XLogoIcon aria-hidden="true" size={22} weight="regular" />, label: "X / Twitter", state: "integrated" },
  { detail: "Channels and public groups", icon: <TelegramLogoIcon aria-hidden="true" size={22} weight="regular" />, label: "Telegram", state: "planned" },
  { detail: "Callouts and research", icon: <ProviderMark provider="pumpfun" />, label: "Pump.fun", state: "planned", href: "https://pump.fun/" },
  { detail: "Calls and trade theses", icon: <ProviderMark provider="fomo" />, label: "FOMO", state: "planned", href: "https://fomo.family/" },
  { detail: "Long-form video and Shorts", icon: <YoutubeLogoIcon aria-hidden="true" size={22} weight="regular" />, label: "YouTube", state: "planned" },
  { detail: "Short-form video signals", icon: <TiktokLogoIcon aria-hidden="true" size={22} weight="regular" />, label: "TikTok", state: "planned" },
  { detail: "Posts, Reels and Stories", icon: <InstagramLogoIcon aria-hidden="true" size={22} weight="regular" />, label: "Instagram", state: "planned" },
  { detail: "Discord, Reddit, Farcaster, editorial", icon: <SquaresFourIcon aria-hidden="true" size={22} weight="regular" />, label: "Other sources", state: "planned" },
];

export function SourceCoverageRail({ xAction, telegramAction }: { xAction?: { href: string | null }; telegramAction?: { href: string | null } }) {
  return (
    <section aria-labelledby="source-coverage-title" className={styles.coverage}>
      <header>
        <strong id="source-coverage-title">DALPHA source support</strong>
      </header>
      <div className={styles.sources}>
        {sources.map((source) => (
          <article data-call={source.href ? "true" : undefined} data-state={source.state} key={source.label}>
            <div className={styles.heading}><span className={styles.icon}>{source.icon}</span><strong className={styles.label}>{source.label}</strong></div>
            <small className={styles.detail}>{source.detail}</small>
            <div className={styles.foot}>
              <span className={styles.state}>{source.state === "integrated" ? <><CheckIcon aria-hidden="true" size={12} weight="bold" />Integrated</> : "Planned"}</span>
              {xAction && source.label === "X / Twitter" ? (
                xAction.href
                  ? <a aria-label={X_DRAFT_DISCLOSURE} className={styles.action} href={xAction.href} rel="noreferrer" target="_blank" title={X_DRAFT_DISCLOSURE}>Create post</a>
                  : <span aria-disabled="true" aria-label={X_DRAFT_UNAVAILABLE} className={styles.action} title={X_DRAFT_UNAVAILABLE}>Create post</span>
              ) : telegramAction && source.label === "Telegram" ? (
                telegramAction.href
                  ? <a aria-label={TELEGRAM_DRAFT_DISCLOSURE} className={styles.action} href={telegramAction.href} rel="noreferrer" target="_blank" title={TELEGRAM_DRAFT_DISCLOSURE}>Create post</a>
                  : <span aria-disabled="true" aria-label={TELEGRAM_DRAFT_UNAVAILABLE} className={styles.action} title={TELEGRAM_DRAFT_UNAVAILABLE}>Create post</span>
              ) : source.href ? (
                <a aria-label={`${source.label}. ${CALL_DISCLOSURE}`} className={styles.action} href={source.href} rel="noreferrer" target="_blank" title={CALL_DISCLOSURE}>Open app</a>
              ) : null}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
