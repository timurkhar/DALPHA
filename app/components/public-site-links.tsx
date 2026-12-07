"use client";

import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { ProviderMark, type ActionProvider } from "@/components/product-ui/product-ui";

type LinkKey = "x" | "xCommunity" | "telegram" | "telegramChannel" | "pumpfun";
type SiteLinks = Record<LinkKey, string | null>;
const emptyLinks: SiteLinks = { x: null, xCommunity: null, telegram: null, telegramChannel: null, pumpfun: null };
const SiteLinksContext = createContext<SiteLinks>(emptyLinks);

export function PublicSiteLinksProvider({ children, fallbackX, fallbackBot }: {
  children: ReactNode; fallbackX?: string; fallbackBot?: string;
}) {
  const pathname = usePathname();
  const bareRoute = pathname === "/login" || pathname === "/coming-soon";
  const [links, setLinks] = useState<SiteLinks>(() => ({
    ...emptyLinks, x: safeChannelUrl(fallbackX, "x"), telegram: safeChannelUrl(fallbackBot, "telegram"),
  }));

  useEffect(() => {
    if (bareRoute) return;
    let controller: AbortController | null = null;
    let disposed = false;
    const refresh = async () => {
      if (document.visibilityState === "hidden") return;
      controller?.abort();
      const request = new AbortController();
      controller = request;
      try {
        const response = await fetch("/api/live/social-links", { cache: "no-store", signal: request.signal });
        if (!response.ok) return;
        const payload: unknown = await response.json();
        if (!payload || typeof payload !== "object" || !("revisionId" in payload) || !("links" in payload)) return;
        const { revisionId, links: values } = payload;
        if (typeof revisionId !== "string" || !revisionId || !values || typeof values !== "object" || Array.isArray(values)) return;
        if (disposed || request.signal.aborted) return;
        const urls = values as Record<string, unknown>;
        setLinks(Object.fromEntries(Object.keys(emptyLinks).map((key) => [key, safeChannelUrl(urls[key], key as LinkKey)])) as SiteLinks);
      } catch {
        // Keep the last known revision when the public read is unavailable.
      }
    };
    void refresh();
    const interval = window.setInterval(() => void refresh(), 30_000);
    const onVisibility = () => void refresh();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      disposed = true;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
      controller?.abort();
    };
  }, [bareRoute]);

  return <SiteLinksContext.Provider value={links}>{children}</SiteLinksContext.Provider>;
}

export function PublicExternalChannels({ mobile = false }: { mobile?: boolean }) {
  const links = useContext(SiteLinksContext);
  const channels = [["x", "X", "x"], ["telegramChannel", "Telegram", "telegram"], ["pumpfun", "Pump.fun", "pumpfun"]] as const;
  return (
    <nav aria-label={mobile ? "DALPHA mobile external channels" : "DALPHA external channels"} className={mobile ? "mobile-navigation-channels" : "topbar-channel-links"}>
      {channels.map(([key, label, provider]) => (
        <a aria-disabled={links[key] ? undefined : true} aria-label={`Open ${label}`} href={links[key] ?? undefined} key={key} rel="noreferrer" tabIndex={links[key] ? undefined : -1} target="_blank" title={links[key] ? label : `${label} · Link pending`}>
          <ProviderMark mono={provider === "telegram"} provider={provider} />{mobile ? <span>{label}</span> : null}
        </a>
      ))}
    </nav>
  );
}

export function PublicChannelActions() {
  const links = useContext(SiteLinksContext);
  return (
    <div aria-label="DALPHA community destinations" className="public-channel-actions">
      <ChannelButton href={links.x} label="X / Twitter" note="Source network and public research" provider="x" />
      <ChannelButton href={links.xCommunity} label="X Community" note="Join the DALPHA research community" provider="x" />
      <ChannelButton href={links.telegram} label="Telegram bot" note="Signals and evidence notifications" provider="telegram" />
      <ChannelButton href={links.telegramChannel} label="Telegram channel" note="Public research and market updates" provider="telegram" />
      <ChannelButton href={links.pumpfun} label="Pump.fun" note="Open the official DALPHA token page" provider="pumpfun" />
    </div>
  );
}

function ChannelButton({ href, label, note, provider }: { href: string | null; label: string; note: string; provider: ActionProvider }) {
  const content = <><b><ProviderMark provider={provider} /></b><span><strong>{label}</strong><small>{note}</small></span><em>{href ? "Open" : "Link pending"}</em></>;
  return href
    ? <a className="public-channel-button" href={href} rel="noreferrer" target="_blank">{content}</a>
    : <div aria-disabled="true" className="public-channel-button is-disabled">{content}</div>;
}

function safeChannelUrl(value: unknown, kind: LinkKey): string | null {
  if (typeof value !== "string") return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port) return null;
    const host = parsed.hostname.toLowerCase();
    if ((kind === "x" || kind === "xCommunity") && !["x.com", "www.x.com", "twitter.com", "www.twitter.com"].includes(host)) return null;
    if (kind === "xCommunity" && !parsed.pathname.startsWith("/i/communities/")) return null;
    if ((kind === "telegram" || kind === "telegramChannel") && !["t.me", "www.t.me", "telegram.me", "www.telegram.me"].includes(host)) return null;
    if (kind === "pumpfun" && !["pump.fun", "www.pump.fun"].includes(host)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}
