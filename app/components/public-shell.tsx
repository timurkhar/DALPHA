"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import {
  BookOpenTextIcon,
  BellIcon,
  BroadcastIcon,
  CirclesFourIcon,
  ChartBarIcon,
  CoinsIcon,
  GraphIcon,
  ListIcon,
  LockIcon,
  MoonIcon,
  SidebarSimpleIcon,
  SunIcon,
  TrendUpIcon,
  TrophyIcon,
  WalletIcon,
  WaveformIcon,
} from "@phosphor-icons/react";
import { CaseuiSocialOrbitIcon } from "@/components/dalpha-icons";
import { ParticipantHeaderAction } from "@/components/participant/participant-header-action";
import { PublicNotificationClient } from "@/components/public-notification-client";
import { PublicSearch } from "@/components/public-search";
import { publicAnalyticsSurface } from "@/lib/public-analytics";

const navigation = [
  ["Overview", "/", CirclesFourIcon],
  ["Feed", "/feed", BroadcastIcon],
  ["Leaderboard", "/leaderboard", TrophyIcon],
  ["Rewards", "/rewards", CoinsIcon],
  ["Hot Motion", "/hot-motion", WaveformIcon],
  ["Social Radar", "/social-radar", CaseuiSocialOrbitIcon],
  ["Alpha Threads", "/alpha-threads", TrendUpIcon],
  ["Intelligence Graph", "/intelligence-graph", GraphIcon],
  ["Token Board", "/token-board", ChartBarIcon],
  ["DALPHA Launchpad", "/launchpad", LockIcon, "locked"],
  ["Wallets", "/wallets", WalletIcon],
  ["Notifications", "/notifications", BellIcon],
  ["Journal Brain", "/journal-brain", BookOpenTextIcon],
  ["Documentation", "/docs", BookOpenTextIcon],
] as const;

const SIDEBAR_STORAGE_KEY = "dalpha:public-sidebar-collapsed";
const THEME_STORAGE_KEY = "dalpha:public-theme";
const PUBLIC_HEALTH_POLL_INTERVAL_MS = 15_000;
export function PublicShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const bareRoute = pathname === "/login" || pathname === "/coming-soon";
  const [collapsed, setCollapsed] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [apiStatus, setApiStatus] = useState<"checking" | "online" | "offline">("checking");

  useEffect(() => {
    if (bareRoute) return;
    setCollapsed(window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1");
    setTheme(window.localStorage.getItem(THEME_STORAGE_KEY) === "light" ? "light" : "dark");
    let controller: AbortController | null = null;
    const checkApi = () => {
      controller?.abort();
      controller = new AbortController();
      fetch("/api/public-health", { cache: "no-store", signal: controller.signal })
        .then((response) => response.ok ? response.json() as Promise<{ online?: boolean }> : null)
        .then((payload) => setApiStatus(payload?.online ? "online" : "offline"))
        .catch((error: unknown) => {
          if (!(error instanceof DOMException) || error.name !== "AbortError") setApiStatus("offline");
        });
    };
    checkApi();
    const interval = window.setInterval(checkApi, PUBLIC_HEALTH_POLL_INTERVAL_MS);
    return () => {
      window.clearInterval(interval);
      controller?.abort();
    };
  }, [bareRoute]);

  function toggleSidebar() {
    setCollapsed((current) => {
      const next = !current;
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "1" : "0");
      return next;
    });
  }

  function toggleTheme() {
    setTheme((current) => {
      const next = current === "dark" ? "light" : "dark";
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
      return next;
    });
  }

  if (bareRoute) return children;

  return (
    <div className={`public-shell app-shell caseui-shell theme-${theme} ${collapsed ? "sidebar-collapsed" : ""}`} data-api-status={apiStatus}>
      <aside className="public-sidebar sidebar caseui-sidebar">
        <div className="sidebar-brand-row">
          <Link className="public-brand brand caseui-brand" href="/" title="DALPHA | Where Alpha?">
            <span className="brand-mark"><Image alt="" className="brand-art" height={34} priority src="/dalpha-mark.svg" width={51} /></span>
            <span className="sidebar-brand-copy">
              <strong>DALPHA</strong>
              <small>WHERE ALPHA?</small>
            </span>
          </Link>
        </div>

        <nav aria-label="Public navigation" className="nav-list caseui-side-nav">
          {navigation.map(([label, href, Icon, status]) => {
            const active = isNavigationActive(pathname, href);
            return (
              <Link
                className={`nav-item ${active ? "active" : ""}`}
                data-lock-state={status === "locked" ? "locked" : undefined}
                data-reward={href === "/rewards" ? "true" : undefined}
                data-umami-event="public_navigation_clicked"
                data-umami-event-surface={publicAnalyticsSurface(href) ?? "unknown"}
                href={href}
                key={href}
              >
                <Icon className="nav-icon" size={17} weight={active ? "duotone" : "light"} />
                <span className="nav-label">{label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <nav aria-label="Legal" className="sidebar-legal-links">
            <Link href="/terms">Terms</Link>
            <Link href="/privacy">Privacy</Link>
          </nav>
          <button
            aria-label={collapsed ? "Expand menu" : "Collapse menu"}
            className="sidebar-collapse-button sidebar-footer-collapse"
            onClick={toggleSidebar}
            title={collapsed ? "Expand menu" : "Collapse menu"}
            type="button"
          >
            <SidebarSimpleIcon mirrored={collapsed} size={16} weight="light" />
            <span>{collapsed ? "Expand menu" : "Collapse menu"}</span>
          </button>
        </div>
      </aside>

      <main className="public-main main-panel">
        <details className="mobile-navigation" suppressHydrationWarning>
          <summary aria-label="Open public navigation">
            <span className="mobile-brand">
              <span className="brand-mark"><Image alt="" className="brand-art" height={30} priority src="/dalpha-mark.svg" width={45} /></span>
              <span><strong>DALPHA</strong><small>WHERE ALPHA?</small></span>
            </span>
            <span className="mobile-menu-button"><ListIcon size={18} /> Menu</span>
          </summary>
          <div className="mobile-navigation-sheet">
            <nav aria-label="Mobile public navigation" className="nav-list">
              {navigation.map(([label, href, Icon, status]) => {
                const active = isNavigationActive(pathname, href);
                return (
                  <Link
                    aria-current={active ? "page" : undefined}
                    className={`nav-item ${active ? "active" : ""}`}
                    data-lock-state={status === "locked" ? "locked" : undefined}
                    data-reward={href === "/rewards" ? "true" : undefined}
                    data-umami-event="public_navigation_clicked"
                    data-umami-event-surface={publicAnalyticsSurface(href) ?? "unknown"}
                    href={href}
                    key={href}
                    onClick={(event) => event.currentTarget.closest("details")?.removeAttribute("open")}
                  >
                    <Icon className="nav-icon" size={17} weight={active ? "duotone" : "light"} />
                    <span className="nav-label">{label}</span>
                  </Link>
                );
              })}
            </nav>
            <div className="mobile-navigation-footer">
              <span>Public read-only</span>
              <span>Evidence, not advice</span>
              <Link href="/terms" onClick={(event) => event.currentTarget.closest("details")?.removeAttribute("open")}>Terms</Link>
              <Link href="/privacy" onClick={(event) => event.currentTarget.closest("details")?.removeAttribute("open")}>Privacy</Link>
            </div>
          </div>
        </details>
        <header className="public-topbar topbar caseui-topbar">
          <PublicSearch />
          <div className="topbar-status">
            <span className="dalpha-demo-indicator">DALPHA · локальный мокап</span>
            <Link
              aria-label="Rewards"
              className="topbar-rewards-action"
              data-umami-event="public_topbar_rewards_clicked"
              href="/rewards"
              title="Rewards"
            >
              <CoinsIcon aria-hidden="true" size={16} weight="duotone" />
            </Link>
            <PublicNotificationClient active={pathname.startsWith("/notifications")} />
            <button
              aria-label={theme === "dark" ? "Use light theme" : "Use dark theme"}
              className="theme-toggle-button"
              onClick={toggleTheme}
              type="button"
            >
              {theme === "dark" ? <SunIcon size={15} /> : <MoonIcon size={15} />}
            </button>
            <ParticipantHeaderAction />
          </div>
        </header>
        {children}
        <footer className="public-site-footer">
          <span>DALPHA <span aria-hidden="true">·</span> Where Alpha?</span>
          <nav aria-label="Site information">
            <a href="/docs">Documentation</a>
            <Link href="/terms">Terms</Link>
            <Link href="/privacy">Privacy</Link>
          </nav>
        </footer>
      </main>
    </div>
  );
}

function isNavigationActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  if (href === "/journal-brain") {
    return pathname.startsWith("/journal-brain") || pathname.startsWith("/reports");
  }
  return pathname.startsWith(href.split("?", 1)[0]);
}
