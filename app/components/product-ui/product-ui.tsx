import { ChartNoAxesCombined, Compass, FileSearch2, Globe2 } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import type { ButtonHTMLAttributes, CSSProperties, HTMLAttributes, ReactNode } from "react";

import { EntityAvatar } from "@/components/entity-avatar";
import { ProductMark } from "@/components/product-mark";
import type { ActionProvider } from "@/lib/provider-destinations";

import { SignalTimestamp } from "./signal-timestamp";
import styles from "./product-ui.module.css";

export type SemanticTone =
  | "neutral"
  | "positive"
  | "warning"
  | "negative"
  | "account"
  | "ticker"
  | "asset";

export function EvidencePostFrame({
  children,
  ...props
}: HTMLAttributes<HTMLElement>) {
  return (
    <article {...props} data-evidence-post-frame="v1">
      {children}
    </article>
  );
}

export function SemanticBadge({
  children,
  motion,
  tone = "neutral",
}: {
  children: ReactNode;
  motion?: "live";
  tone?: SemanticTone;
}) {
  return (
    <span className={`${styles.badge} ${styles[tone]} ${motion === "live" ? styles.badgeLive : ""}`}>
      {motion === "live" ? <i aria-hidden="true" /> : null}
      {children}
    </span>
  );
}

export type { ActionProvider } from "@/lib/provider-destinations";

function XBrandMark() {
  return (
    <svg className={styles.brandIcon} viewBox="0 0 1200 1227" role="presentation">
      <path
        d="M714.163 519.284 1160.89 0h-105.86L667.137 450.887 357.328 0H0l468.492 681.821L0 1226.37h105.866l409.625-476.152 327.181 476.152H1200L714.137 519.284h.026ZM569.165 687.828l-47.468-67.894L144.011 79.694h162.604l304.797 435.991 47.468 67.894 396.2 566.721H892.476L569.165 687.854v-.026Z"
        fill="currentColor"
      />
    </svg>
  );
}

function TelegramBrandMark() {
  return (
    <svg className={styles.brandIcon} viewBox="0 0 1000 1000" role="presentation">
      <circle cx="500" cy="500" fill="#229ED9" r="500" />
      <path
        d="M226.328 494.722c145.761-63.505 242.957-105.372 291.589-125.6 138.855-57.755 167.708-67.787 186.514-68.119 4.137-.072 13.385.953 19.375 5.814 5.059 4.104 6.451 9.649 7.117 13.54.666 3.892 1.495 12.757.836 19.684-7.525 79.061-40.084 270.924-56.648 359.474-7.009 37.469-20.81 50.032-34.17 51.262-29.036 2.672-51.085-19.189-79.208-37.624-44.006-28.847-68.867-46.804-111.583-74.953-49.366-32.531-17.364-50.411 10.769-79.632 7.363-7.647 135.296-124.012 137.772-134.568.31-1.32.597-6.241-2.326-8.84-2.924-2.598-7.239-1.71-10.353-1.003-4.413 1.002-74.715 47.468-210.903 139.399-19.954 13.702-38.029 20.378-54.222 20.029-17.853-.386-52.194-10.095-77.723-18.393-31.313-10.179-56.199-15.56-54.032-32.846 1.128-9.004 13.527-18.212 37.196-27.644Z"
        fill="#fff"
      />
    </svg>
  );
}

/* Chrome variant: the plane alone, inheriting the theme ink so the control
   row stays monochrome in both themes. Source links keep the branded disc. */
function TelegramGlyphMark() {
  return (
    <svg className={styles.brandIcon} viewBox="0 0 24 24" role="presentation">
      <path
        d="M23.91 3.79 20.3 20.84c-.25 1.21-.98 1.5-2 .94l-5.5-4.07-2.66 2.57c-.3.3-.55.56-1.1.56-.72 0-.6-.27-.84-.95L6.3 13.7.85 12c-1.18-.35-1.19-1.16.26-1.75l21.26-8.2c.97-.43 1.9.24 1.54 1.74Z"
        fill="currentColor"
      />
    </svg>
  );
}

function GmgnBrandMark() {
  return (
    <Image
      alt=""
      className={styles.gmgnBrandIcon}
      height={18}
      src="/gmgn-logo.svg"
      unoptimized
      width={18}
    />
  );
}

function DexScreenerBrandMark() {
  return (
    <Image
      alt=""
      className={`${styles.providerBrandIcon} ${styles.dexScreenerBrandIcon}`}
      height={15}
      src="/dexscreener-logo.svg"
      unoptimized
      width={13}
    />
  );
}

const FOMO_APP_ICON = "data:image/png;base64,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";

function FomoBrandMark() {
  return (
    <Image
      alt=""
      className={`${styles.providerBrandIcon} ${styles.fomoBrandIcon}`}
      height={16}
      src={FOMO_APP_ICON}
      unoptimized
      width={16}
    />
  );
}

function PumpfunBrandMark() {
  return (
    <svg className={`${styles.providerBrandIcon} ${styles.pumpfunBrandIcon}`} viewBox="0 0 200 200" role="presentation">
      <path d="M21.8855 184.247C-2.01603 162.076 -3.41853 124.726 18.753 100.824L94.7609 18.8855C116.932 -5.01605 154.282 -6.41855 178.184 15.7529C202.085 37.9244 203.488 75.274 181.316 99.1756L105.308 181.115C83.1367 205.016 45.7871 206.419 21.8855 184.247Z" fill="white" />
      <path fillRule="evenodd" clipRule="evenodd" d="M18.753 100.824C-3.41853 124.726 -2.01603 162.076 21.8855 184.247C45.7871 206.419 83.1367 205.016 105.308 181.115L145.81 137.452L59.2549 57.1621L18.753 100.824ZM40.6908 123.847C41.4209 122.946 41.2828 121.625 40.3824 120.895C39.482 120.165 38.1603 120.303 37.4302 121.203L34.9463 124.267C34.2162 125.167 34.3543 126.489 35.2547 127.219C36.1551 127.949 37.4768 127.811 38.2068 126.91L40.6908 123.847ZM34.5525 135.781C34.7653 134.641 34.014 133.545 32.8745 133.332C31.735 133.12 30.6388 133.871 30.4261 135.01C29.2814 141.142 29.7013 147.239 31.4916 152.718C31.8516 153.82 33.0367 154.421 34.1385 154.061C35.2404 153.701 35.8417 152.516 35.4816 151.414C33.9159 146.623 33.5335 141.24 34.5525 135.781ZM39.6257 160.27C38.8184 159.438 37.4897 159.418 36.6578 160.225C35.8259 161.032 35.8059 162.361 36.6131 163.193L40.0892 166.775C40.8964 167.607 42.2252 167.627 43.0571 166.82C43.889 166.013 43.909 164.684 43.1018 163.852L39.6257 160.27Z" fill="#5FCB88" />
      <path fillRule="evenodd" clipRule="evenodd" d="M3.06623 138.152C5.76813 147.035 10.7861 155.343 18.084 162.112C40.0735 182.51 74.4351 181.22 94.8329 159.23L161.563 87.2934C181.961 65.304 180.67 30.9424 158.681 10.5446C153.808 6.02469 148.328 2.56968 142.527 0.168847C155.378 1.14043 168.001 6.30744 178.184 15.7529C202.085 37.9244 203.488 75.274 181.316 99.1756L105.308 181.115C83.1367 205.016 45.7871 206.419 21.8855 184.247C8.6076 171.93 2.27306 154.929 3.06623 138.152Z" fill="#629393" fillOpacity="0.4" />
      <path fillRule="evenodd" clipRule="evenodd" d="M140.341 130.232L174.776 93.1092C193.598 72.8194 192.407 41.1138 172.117 22.2927C151.827 3.47151 120.122 4.66206 101.301 24.9518L66.8651 62.0744L140.341 130.232ZM181.316 99.1756C203.488 75.274 202.085 37.9244 178.184 15.7529C154.282 -6.41855 116.932 -5.01605 94.7609 18.8855L54.259 62.5478L140.814 142.838L181.316 99.1756Z" fill="#1D3934" />
      <path fillRule="evenodd" clipRule="evenodd" d="M25.2927 106.891L60.7988 68.6141L54.259 62.5478L18.753 100.824C-3.41853 124.726 -2.01603 162.076 21.8855 184.247C45.7871 206.419 83.1367 205.016 105.308 181.115L140.814 142.838L134.275 136.771L98.7685 175.048C79.9473 195.338 48.2417 196.528 27.9519 177.707C7.66214 158.886 6.47158 127.181 25.2927 106.891Z" fill="#1D3934" />
    </svg>
  );
}

function SolscanBrandMark() {
  return <ThemeAwareExplorerBrandMark darkThemeSrc="/solscan-logo.svg" lightThemeSrc="/solscan-logo-light.svg" />;
}

function ThemeAwareExplorerBrandMark({
  darkThemeSrc,
  lightThemeSrc,
}: {
  darkThemeSrc: string;
  lightThemeSrc: string;
}) {
  return (
    <>
      <Image
        alt=""
        className={`${styles.providerBrandIcon} ${styles.explorerBrandIcon} ${styles.darkThemeBrandIcon}`}
        height={14}
        src={darkThemeSrc}
        unoptimized
        width={14}
      />
      <Image
        alt=""
        className={`${styles.providerBrandIcon} ${styles.explorerBrandIcon} ${styles.lightThemeBrandIcon}`}
        height={14}
        src={lightThemeSrc}
        unoptimized
        width={14}
      />
    </>
  );
}

function EtherscanBrandMark() {
  return <ThemeAwareExplorerBrandMark darkThemeSrc="/etherscan-logo-light.svg" lightThemeSrc="/etherscan-logo.svg" />;
}

function BscScanBrandMark() {
  return <ThemeAwareExplorerBrandMark darkThemeSrc="/bscscan-logo-light.svg" lightThemeSrc="/bscscan-logo.svg" />;
}

function BaseScanBrandMark() {
  return <ThemeAwareExplorerBrandMark darkThemeSrc="/basescan-logo-light.svg" lightThemeSrc="/basescan-logo.svg" />;
}

function BlockscoutBrandMark() {
  return <ThemeAwareExplorerBrandMark darkThemeSrc="/blockscout-logo-light.svg" lightThemeSrc="/blockscout-logo.svg" />;
}

function providerMarkContent(provider: ActionProvider, mono = false): ReactNode {
  if (mono && provider === "telegram") return <TelegramGlyphMark />;
  switch (provider) {
    case "caseui": return <ProductMark />;
    case "dossier": return <FileSearch2 size={13} strokeWidth={1.8} />;
    case "chart": return <ChartNoAxesCombined size={12} strokeWidth={1.8} />;
    case "x": return <XBrandMark />;
    case "telegram": return <TelegramBrandMark />;
    case "fomo": return <FomoBrandMark />;
    case "pumpfun": return <PumpfunBrandMark />;
    case "gmgn": return <GmgnBrandMark />;
    case "dexscreener": return <DexScreenerBrandMark />;
    case "solscan": return <SolscanBrandMark />;
    case "etherscan": return <EtherscanBrandMark />;
    case "bscscan": return <BscScanBrandMark />;
    case "basescan": return <BaseScanBrandMark />;
    case "blockscout": return <BlockscoutBrandMark />;
    case "explorer": return <Compass size={13} strokeWidth={1.8} />;
    case "website":
    case "external": return <Globe2 size={12} strokeWidth={1.8} />;
    case "terminal": return "⌁";
  }
}

export function ProviderMark({
  children,
  mono = false,
  provider,
}: {
  /* A caller-supplied glyph in the same disc, for a destination that is not a provider (a chain). */
  children?: ReactNode;
  mono?: boolean;
  provider: ActionProvider;
}) {
  return (
    <span className={styles.providerMark} data-mono={mono ? "true" : undefined} data-provider={provider} aria-hidden="true">
      {children ?? providerMarkContent(provider, mono)}
    </span>
  );
}

export function ActionLink({
  ariaLabel,
  children,
  href,
  kind = "internal",
  mark,
  mobileLabel,
  provider,
  title,
}: {
  ariaLabel?: string;
  children: ReactNode;
  href: string;
  kind?: "internal" | "source" | "market" | "explorer";
  mark?: ReactNode;
  mobileLabel?: string;
  provider?: ActionProvider;
  title?: string;
}) {
  const resolvedProvider: ActionProvider = provider ?? (
    kind === "internal" ? "caseui" : "external"
  );
  const content = (
    <>
      <ProviderMark provider={resolvedProvider}>{mark}</ProviderMark>
      <span className={mobileLabel ? styles.actionDesktopLabel : undefined}>{children}</span>
      {mobileLabel ? <span className={styles.actionMobileLabel}>{mobileLabel}</span> : null}
    </>
  );

  if (kind === "internal") {
    return <Link aria-label={ariaLabel} className={`${styles.action} ${styles[kind]}`} data-provider={resolvedProvider} href={href} title={title}>{content}</Link>;
  }
  return <a aria-label={ariaLabel} className={`${styles.action} ${styles[kind]}`} data-provider={resolvedProvider} href={href} rel="noreferrer" target="_blank" title={title}>{content}</a>;
}

export function ActionBar({
  ariaLabel = "Actions",
  children,
}: {
  ariaLabel?: string;
  children: ReactNode;
}) {
  return <nav aria-label={ariaLabel} className={styles.actionRow}>{children}</nav>;
}

export function ActionButton({
  children,
  className = "",
  tone = "neutral",
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  children: ReactNode;
  tone?: "neutral" | "positive" | "negative";
}) {
  const toneClass = tone === "positive"
    ? styles.actionPositive
    : tone === "negative"
      ? styles.actionNegative
      : styles.actionNeutral;
  return (
    <button
      {...props}
      className={`${styles.action} ${styles.actionButton} ${toneClass} ${className}`.trim()}
      type={type}
    >
      {children}
    </button>
  );
}

export function EntityIdentity({
  detail,
  href,
  imageUrl,
  kind,
  label,
  meta,
  provider,
  showKind = true,
  title,
  visual,
}: {
  detail?: string;
  href?: string;
  imageUrl?: string | null;
  kind: "account" | "ticker" | "asset" | "wallet" | "system";
  label: string;
  meta: string;
  provider?: "telegram" | "x";
  showKind?: boolean;
  title: string;
  visual?: ReactNode;
}) {
  const kindLabel = kind === "asset" ? "exact asset" : kind;
  return (
    <div className={styles.identity} data-kind={kind}>
      {visual ? (
        <span className={`${styles.identityAvatar} ${styles.identitySystemAvatar}`}>{visual}</span>
      ) : kind === "system" ? (
        <span className={`${styles.identityAvatar} ${styles.identitySystemAvatar}`}><ProductMark /></span>
      ) : kind === "account" && provider === "telegram" && !imageUrl ? (
        <span className={`${styles.identityAvatar} ${styles.identityProviderAvatar}`} data-provider="telegram"><TelegramBrandMark /></span>
      ) : (
        <EntityAvatar
          className={styles.identityAvatar}
          imageUrl={imageUrl}
          label={label.slice(0, 2).toUpperCase()}
          seed={`${kind}:${label}`}
          shape={kind === "account" ? "circle" : "square"}
        />
      )}
      <div className={styles.identityCopy}>
        <div className={styles.identityTitle}>
          {href ? <Link className={styles.identityLink} href={href}><strong>{title}</strong></Link> : <strong>{title}</strong>}
        </div>
        <div className={styles.identityMeta}>
          {showKind ? <span className={styles.identityKind}>{kindLabel}</span> : null}
          <span>{meta}</span>
        </div>
        {detail ? <code>{detail}</code> : null}
      </div>
    </div>
  );
}

export function MetricStrip({
  items,
}: {
  items: Array<{ label: string; value: string; note?: string }>;
}) {
  return (
    <dl className={styles.metrics}>
      {items.map((item) => (
        <div key={item.label}>
          <dt>{item.label}</dt>
          <dd>{item.value}</dd>
          {item.note ? <small>{item.note}</small> : null}
        </div>
      ))}
    </dl>
  );
}

export function EvidenceSpectrum({
  eyebrow,
  highLabel = "Positive",
  lowLabel = "Negative",
  metrics = [],
  middleLabel = "Neutral",
  position,
  reading,
  showReading = true,
  summary,
  title,
  tone = "neutral",
}: {
  eyebrow?: string;
  highLabel?: string;
  lowLabel?: string;
  metrics?: Array<{ label: string; value: string }>;
  middleLabel?: string;
  position: number | null;
  reading: string;
  showReading?: boolean;
  summary?: string;
  title: string;
  tone?: "negative" | "neutral" | "positive" | "unknown";
}) {
  const boundedPosition = position === null ? 0 : Math.max(-1, Math.min(1, position));
  const markerPosition = `${((boundedPosition + 1) / 2) * 100}%`;
  const spectrumStyle = { "--evidence-spectrum-position": markerPosition } as CSSProperties;
  return (
    <section className={styles.spectrum} data-tone={tone} style={spectrumStyle}>
      <header>
        <div>
          {eyebrow ? <span>{eyebrow}</span> : null}
          <strong>{title}</strong>
          {summary ? <p>{summary}</p> : null}
        </div>
        {showReading ? (
          <div className={styles.spectrumReading}>
            <small>Current read</small>
            <strong>{reading}</strong>
          </div>
        ) : null}
      </header>
      <div className={styles.spectrumPlot}>
        <div
          aria-label={`${title}: ${reading}. ${lowLabel} to ${highLabel}.`}
          aria-valuemax={100}
          aria-valuemin={-100}
          aria-valuenow={Math.round(boundedPosition * 100)}
          className={styles.spectrumTrack}
          role="meter"
        >
          <i aria-hidden="true" />
        </div>
        <div className={styles.spectrumLabels} aria-hidden="true">
          <span>{lowLabel}</span>
          <span>{middleLabel}</span>
          <span>{highLabel}</span>
        </div>
      </div>
      {metrics.length ? (
        <dl className={styles.spectrumMetrics}>
          {metrics.map((item) => (
            <div key={item.label}>
              <dt>{item.label}</dt>
              <dd>{item.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </section>
  );
}

export function OutcomeMultiple({
  children,
  value,
}: {
  children?: ReactNode;
  value?: number | string | null;
}) {
  const numericValue = typeof value === "number" ? value : Number.parseFloat(String(value ?? ""));
  const tone = Number.isFinite(numericValue)
    ? numericValue > 1
      ? "positive"
      : numericValue < 1
        ? "negative"
        : "neutral"
    : "neutral";
  const toneClass = tone === "positive"
    ? styles.outcomePositive
    : tone === "negative"
      ? styles.outcomeNegative
      : styles.outcomeNeutral;
  const label = children ?? (Number.isFinite(numericValue) ? `${numericValue.toFixed(numericValue >= 10 ? 1 : 2)}×` : value);

  return (
    <span className={`${styles.outcomeMultiple} ${toneClass}`} data-outcome={tone}>
      {label}
    </span>
  );
}

export function EvidencePost({
  actions,
  arrival,
  author,
  authorHref,
  authorImageUrl,
  authorVisual,
  authorKind = "account",
  authorName,
  authorPlatform = "X / Twitter",
  authorTitle,
  badges,
  children,
  contentLabel,
  dateTime,
  density = "default",
  engagement,
  headline,
  interpretation,
  kind = "social",
  market,
  media,
  metrics,
  quotedContext,
  precedingContext,
  sourceLabel = "Source post",
  sidecar,
  supplement,
  timestamp,
  id,
}: {
  actions?: ReactNode;
  arrival?: "new" | null;
  author: string;
  authorHref?: string;
  authorImageUrl?: string | null;
  authorVisual?: ReactNode;
  authorKind?: "account" | "system";
  authorName?: string;
  authorPlatform?: string;
  authorTitle?: string;
  badges: Array<{ label: string; tone?: SemanticTone }>;
  children: ReactNode;
  contentLabel?: string;
  dateTime?: string;
  density?: "default" | "compact";
  engagement?: string;
  headline?: ReactNode;
  interpretation?: ReactNode;
  kind?: "social" | "token" | "narrative" | "project" | "confirmation";
  market?: {
    cap: string;
    price: string;
    source: string;
    title?: string;
    currentCap?: string;
    athCap?: string;
    currentMultiple?: string;
    peakMultiple?: string;
    change?: string;
    context?: string;
    layout?: "signal" | "standard";
    capLabel?: string;
    currentLabel?: string;
    peakLabel?: string;
    status?: {
      title: string;
      detail: string;
      tone?: "neutral" | "positive" | "negative" | "warning";
    };
    caller?: {
      firstAt: string;
      firstCap: string;
      peakFromFirst?: string;
      totalPosts: number;
      history: Array<{ at: string; cap: string }>;
    };
  };
  media?: ReactNode;
  metrics?: Array<{ label: string; value: string; note?: string }>;
  quotedContext?: ReactNode;
  precedingContext?: ReactNode;
  sourceLabel?: string | null;
  sidecar?: ReactNode;
  supplement?: ReactNode;
  timestamp: string;
  id?: string;
}) {
  const fixedSignalGrid = market?.layout === "signal"
    || (market?.title?.toLowerCase().includes("dalpha signal") ?? false);
  const identityHeader = (
    <header className={styles.postHeader}>
      <EntityIdentity
        href={authorHref}
        imageUrl={authorImageUrl}
        kind={authorKind}
        label={author}
        meta={authorName && authorName !== authorPlatform ? `${authorName} · ${authorPlatform}` : authorPlatform}
        provider={authorPlatform === "Telegram" ? "telegram" : authorPlatform === "X / Twitter" ? "x" : undefined}
        showKind={false}
        title={authorTitle ?? `@${author}`}
        visual={authorVisual}
      />
      <div className={styles.postTime}>
        {contentLabel ? <span className={styles.contentLabel}>{contentLabel}</span> : null}
        {kind !== "social" ? <time>{timestamp}</time> : null}
        {kind !== "social" && engagement ? <span>{engagement}</span> : null}
      </div>
    </header>
  );
  const badgesRow = badges.length ? (
    <div className={styles.badgeRow}>
      {badges.map((badge) => <SemanticBadge key={badge.label} tone={badge.tone}>{badge.label}</SemanticBadge>)}
    </div>
  ) : null;
  const sourceMaterial = (
    <section className={styles.sourceEvidence}>
      {sourceLabel ? <span className={styles.evidenceLabel}>{sourceLabel}</span> : null}
      <div className={styles.postBody}>{children}</div>
      {media ? (
        <figure className={styles.mediaFigure}>
          <div className={styles.postMedia}>{media}</div>
        </figure>
      ) : null}
    </section>
  );
  return (
    <div
      className={styles.postUnit}
      data-arrival={arrival ?? undefined}
      data-density={density}
      data-has-market={market || sidecar ? "true" : "false"}
      data-post-kind={kind}
      data-social-signal={kind === "social" ? "true" : undefined}
    >
    <EvidencePostFrame
      className={styles.post}
      data-kind={kind}
      data-post-anatomy={kind === "social" ? "social-signal-v1" : undefined}
      id={id}
    >
      {kind === "social" ? (
        <div className={styles.socialPostMaterial}>
          {precedingContext ? <aside className={styles.precedingContext}>{precedingContext}</aside> : null}
          {identityHeader}
          {badgesRow}
          {headline ? <div className={styles.postHeadline}><span>{kind}</span><h3>{headline}</h3></div> : null}
          {sourceMaterial}
        </div>
      ) : (
        <>
          {identityHeader}
          {badgesRow}
          {headline ? <div className={styles.postHeadline}><span>{kind}</span><h3>{headline}</h3></div> : null}
          {precedingContext ? <aside className={styles.precedingContext}>{precedingContext}</aside> : null}
          {sourceMaterial}
        </>
      )}
      {metrics?.length ? <MetricStrip items={metrics} /> : null}
      {quotedContext ? (
        <aside className={styles.quote}>
          <span className={styles.evidenceLabel}>Quoted context</span>
          <div>{quotedContext}</div>
        </aside>
      ) : null}
      {interpretation ? (
        <aside className={styles.interpretation}>
          <span className={styles.evidenceLabel}>Brain interpretation</span>
          <div>{interpretation}</div>
        </aside>
      ) : null}
      {actions || kind === "social" ? (
        <footer className={styles.postFooter}>
          {actions ? <ActionBar ariaLabel="Post actions">{actions}</ActionBar> : null}
          {kind === "social" ? (
            <div className={styles.socialPostMeta}>
              {engagement ? <span>{engagement}</span> : null}
              <SignalTimestamp
                absolute={timestamp}
                className={styles.socialPostTimestamp}
                value={dateTime}
              />
            </div>
          ) : null}
        </footer>
      ) : null}
    </EvidencePostFrame>
    {sidecar ? sidecar : market?.layout === "signal" ? (
      <SignalPerformanceRail market={market} />
    ) : market ? (
      <aside className={`${styles.eventMarket} ${styles.marketSidecar}`} aria-label={market.title ?? "Market at post"}>
        <header><span>{market.title ?? "Market at post"}</span><small>{market.source}</small></header>
        {market.status ? (
          <div className={styles.eventMarketStatus} data-tone={market.status.tone ?? "neutral"}>
            <strong>{market.status.title}</strong>
            <span>{market.status.detail}</span>
          </div>
        ) : null}
        {fixedSignalGrid || !market.status ? (
          <dl className={fixedSignalGrid ? styles.signalMarketGrid : undefined}>
            <div><dt>{market.capLabel ?? "Call cap"}</dt><dd>{market.cap}</dd></div>
            {!fixedSignalGrid ? <div><dt>Price</dt><dd>{market.price}</dd></div> : null}
            {market.currentCap || fixedSignalGrid ? (
              <MarketCheckpoint cap={market.currentCap} label={market.currentLabel ?? "Now"} multiple={market.currentMultiple} />
            ) : null}
            {market.athCap || fixedSignalGrid ? (
              <MarketCheckpoint cap={market.athCap} label={market.peakLabel ?? "ATH after call"} multiple={market.peakMultiple} />
            ) : null}
          </dl>
        ) : null}
        {market.caller ? (
          <section className={styles.callerHistory} aria-label={`Call history for @${author}`}>
            <header>
              <span>Caller history</span>
              <small>{market.caller.totalPosts} token post{market.caller.totalPosts === 1 ? "" : "s"}</small>
            </header>
            <div className={styles.callerOrigin}>
              <span><small>First tracked</small><strong>{market.caller.firstAt}</strong></span>
              <span><small>Entry cap</small><strong>{market.caller.firstCap}</strong></span>
              {market.caller.peakFromFirst ? <span><small>Token peak / first</small><strong><OutcomeMultiple value={market.caller.peakFromFirst} /></strong></span> : null}
            </div>
            {market.caller.history.length ? (
              <div className={styles.callerHistoryList}>
                {market.caller.history.map((item, index) => <span key={`${item.at}:${item.cap}:${index}`}><time>{item.at}</time><strong>{item.cap}</strong></span>)}
              </div>
            ) : null}
          </section>
        ) : null}
      </aside>
    ) : null}
    {supplement ? <div className={styles.postSupplement}>{supplement}</div> : null}
    </div>
  );
}

function SignalPerformanceRail({
  market,
}: {
  market: {
    cap: string;
    source: string;
    title?: string;
    currentCap?: string;
    athCap?: string;
    currentMultiple?: string;
    peakMultiple?: string;
    capLabel?: string;
    currentLabel?: string;
    peakLabel?: string;
    change?: string;
    context?: string;
    status?: {
      title: string;
      detail: string;
      tone?: "neutral" | "positive" | "negative" | "warning";
    };
  };
}) {
  const multiple = market.currentMultiple;
  const multipleValue = multiple ? Number.parseFloat(multiple) : Number.NaN;
  const peakValue = market.peakMultiple ? Number.parseFloat(market.peakMultiple) : Number.NaN;
  const tone = Number.isFinite(multipleValue)
    ? multipleValue > 1
      ? "positive"
      : multipleValue < 1
        ? "negative"
        : "neutral"
    : market.status?.tone ?? "neutral";
  const checkpointPosition = Number.isFinite(multipleValue) && Number.isFinite(peakValue) && peakValue > 1
    ? `${5 + Math.max(0, Math.min(1, (multipleValue - 1) / (peakValue - 1))) * 90}%`
    : "50%";
  const railStyle = { "--signal-checkpoint-now": checkpointPosition } as CSSProperties;

  return (
    <aside
      aria-label="Call Performance since the first actionable call"
      className={`${styles.eventMarket} ${styles.marketSidecar} ${styles.signalPerformance}`}
      data-tone={tone}
    >
      <div className={styles.signalPerformanceLead}>
        <span>Since first call</span>
        <strong>{multiple ?? "—"}</strong>
        <small>{market.change ?? market.status?.detail ?? "Outcome pending"}</small>
      </div>
      <div className={styles.signalCheckpointRail} style={railStyle}>
        <div aria-hidden="true" className={styles.signalCheckpointLine}><i /><i /><i /></div>
        <dl>
          <SignalCheckpoint label={market.capLabel ?? "First call"} value={market.cap} />
          <SignalCheckpoint label={market.currentLabel ?? "Now"} tone={tone} value={market.currentCap} />
          <SignalCheckpoint label={market.peakLabel ?? "ATH after call"} tone="peak" value={market.athCap} />
        </dl>
      </div>
      <p className={styles.signalEpisodeContext}>{market.context ?? market.status?.title}</p>
    </aside>
  );
}

function SignalCheckpoint({
  label,
  tone = "neutral",
  value,
}: {
  label: string;
  tone?: string;
  value?: string;
}) {
  return (
    <div data-tone={tone}>
      <dt>{label}</dt>
      <dd>{value && value !== "—" ? value : "—"}</dd>
    </div>
  );
}

function MarketCheckpoint({
  cap,
  label,
  multiple,
}: {
  cap?: string;
  label: string;
  multiple?: string;
}) {
  const hasCap = Boolean(cap && cap !== "—");
  return (
    <div>
      <dt>{label}</dt>
      <dd>{hasCap ? cap : multiple ? <OutcomeMultiple value={multiple} /> : "—"}</dd>
      {hasCap && multiple ? <small><OutcomeMultiple value={multiple} /></small> : null}
    </div>
  );
}

export function EvidenceFeed({
  children,
  layout = "compact",
}: {
  children: ReactNode;
  layout?: "compact" | "dossier" | "wide";
}) {
  return <div className={styles.evidenceFeed} data-layout={layout}>{children}</div>;
}

export function OnchainActivity({
  action,
  actions,
  amount,
  asset,
  marketCap,
  note,
  timestamp,
  wallet,
  walletHandle,
  walletHref,
  walletImageUrl,
}: {
  action:
    | "buy"
    | "sell"
    | "transfer_in"
    | "transfer_out"
    | "supply_allocation"
    | "fee_recipient_changed"
    | "creator_fee_paid"
    | "commission_redirected"
    | "pre_promotion_buy"
    | "post_promotion_sell"
    | "first_buy"
    | "add"
    | "partial_exit"
    | "exit";
  actions?: ReactNode;
  amount: string;
  asset: string;
  marketCap: string;
  note: string;
  timestamp: string;
  wallet: string;
  walletHandle?: string | null;
  walletHref?: string | null;
  walletImageUrl?: string | null;
}) {
  const actionLabel = action.replaceAll("_", " ");
  const actionTone: SemanticTone = (
    action === "buy"
    || action === "first_buy"
    || action === "add"
    || action === "transfer_in"
    || action === "supply_allocation"
    || action === "creator_fee_paid"
    || action === "pre_promotion_buy"
  )
    ? "positive"
    : (
        action === "sell"
        || action === "partial_exit"
        || action === "exit"
        || action === "transfer_out"
        || action === "post_promotion_sell"
      )
      ? "negative"
      : "neutral";
  const actor = (
    <>
      <EntityAvatar
        alt=""
        className={styles.onchainAvatar}
        imageUrl={walletImageUrl}
        label={(walletHandle ?? wallet).replace(/^@/, "").slice(0, 2)}
        seed={`onchain:${walletHandle ?? wallet}`}
        shape="circle"
      />
      <span className={styles.onchainActorCopy}>
        <strong>{wallet}</strong>
        {walletHandle ? <small>@{walletHandle.replace(/^@/, "")}</small> : null}
        <span>{note}</span>
      </span>
    </>
  );
  return (
    <article className={styles.onchainRow} data-tone={actionTone}>
      <div className={styles.onchainEvent}><SemanticBadge tone={actionTone}>{actionLabel}</SemanticBadge><time>{timestamp}</time></div>
      <div className={styles.onchainActor}>
        {walletHref
          ? <Link className={styles.onchainActorLink} href={walletHref}>{actor}</Link>
          : <div className={styles.onchainActorLink}>{actor}</div>}
      </div>
      <div className={styles.onchainAsset}><strong>{asset}</strong><span>{amount}</span></div>
      <div className={styles.onchainMarket}><small>Market cap</small><strong>{marketCap}</strong></div>
      {actions ? <div className={styles.onchainActions}>{actions}</div> : null}
    </article>
  );
}

export function ResearchBrief({
  confidence,
  evidence,
  invalidation,
  summary,
  title,
  watch,
  why,
}: {
  confidence: string;
  evidence: string;
  invalidation: string;
  summary: ReactNode;
  title: string;
  watch: string[];
  why: ReactNode;
}) {
  return (
    <article className={styles.brief}>
      <header><div><span>Research brief</span><h3>{title}</h3></div><SemanticBadge>{confidence} confidence</SemanticBadge></header>
      <section><strong>What changed</strong><div>{summary}</div></section>
      <section><strong>Why it matters</strong><div>{why}</div></section>
      <section className={styles.watch}><strong>Watch next</strong><ul>{watch.map((item) => <li key={item}>{item}</li>)}</ul></section>
      <footer><span><b>Evidence:</b> {evidence}</span><span><b>Invalidation:</b> {invalidation}</span></footer>
    </article>
  );
}

export function TechnicalDisclosure({
  children,
  label,
  meta,
}: {
  children: ReactNode;
  label: string;
  meta: string;
}) {
  return (
    <details className={styles.disclosure}>
      <summary><span><strong>{label}</strong><small>{meta}</small></span><span>Open audit</span></summary>
      <div className={styles.disclosureBody}>{children}</div>
    </details>
  );
}

export function StateMessage({
  body,
  title,
  tone = "neutral",
}: {
  body: string;
  title: string;
  tone?: "neutral" | "warning" | "negative";
}) {
  return <div className={`${styles.state} ${styles[`state-${tone}`]}`}><strong>{title}</strong><p>{body}</p></div>;
}
