"use client";

import {
  AtIcon,
  CoinsIcon,
  FileCodeIcon,
  MagnifyingGlassIcon,
  XIcon,
} from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  type FormEvent,
  type KeyboardEvent,
  useEffect,
  useRef,
  useState,
} from "react";

type SearchResult = {
  kind: "ticker" | "mint" | "account";
  key: string;
  label: string;
  href: string;
  description?: string | null;
  mentionCount: number;
  followers?: number | null;
};

type SearchPayload = {
  items?: SearchResult[];
};

const RESULT_ICONS = {
  ticker: CoinsIcon,
  mint: FileCodeIcon,
  account: AtIcon,
};

export function PublicSearch() {
  const pathname = usePathname() ?? "/";
  const router = useRouter();
  const rootRef = useRef<HTMLDivElement>(null);
  const requestIdRef = useRef(0);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    setQuery("");
    setResults([]);
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    function closeOutside(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, []);

  useEffect(() => {
    const clean = query.trim();
    if (clean.length < 2) {
      setResults([]);
      setUnavailable(false);
      setLoading(false);
      return;
    }
    const requestId = ++requestIdRef.current;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const response = await fetch(`/api/search?q=${encodeURIComponent(searchTerm(clean))}&limit=12`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const payload = await response.json().catch(() => null) as SearchPayload | null;
        if (requestId !== requestIdRef.current) return;
        const direct = directNavigationResult(clean);
        const fetched = response.ok && Array.isArray(payload?.items) ? payload.items : [];
        setResults(dedupe(direct ? [direct, ...fetched] : fetched));
        setUnavailable(!response.ok && !direct);
        setActiveIndex(0);
        setOpen(true);
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        if (requestId === requestIdRef.current) {
          const direct = directNavigationResult(clean);
          setResults(direct ? [direct] : []);
          setUnavailable(!direct);
          setOpen(true);
        }
      } finally {
        if (requestId === requestIdRef.current) setLoading(false);
      }
    }, 180);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const target = results[activeIndex] ?? results[0] ?? directNavigationResult(query);
    if (target) {
      setOpen(false);
      router.push(target.href);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) => Math.min(index + 1, Math.max(results.length - 1, 0)));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  }

  const hasQuery = query.trim().length >= 2;
  return (
    <div className="top-search public-search" ref={rootRef}>
      <form className="public-search-form" onSubmit={submit} role="search">
        <MagnifyingGlassIcon aria-hidden="true" size={17} weight="light" />
        <input
          aria-autocomplete="list"
          aria-controls="public-search-results"
          aria-expanded={open}
          aria-label="Search tickers, token contracts, and accounts"
          autoComplete="off"
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          onFocus={() => hasQuery && setOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder="Ticker, token address, or @account"
          value={query}
        />
        {loading ? <span aria-label="Searching" className="public-search-spinner" /> : null}
        {query ? (
          <button
            aria-label="Clear search"
            className="public-search-clear"
            onClick={() => {
              setQuery("");
              setResults([]);
              setOpen(false);
            }}
            type="button"
          >
            <XIcon size={14} weight="light" />
          </button>
        ) : null}
      </form>
      {open && hasQuery ? (
        <div className="public-search-results" id="public-search-results" role="listbox">
          {results.length ? results.map((result, index) => {
            const Icon = RESULT_ICONS[result.kind];
            return (
              <Link
                aria-selected={index === activeIndex}
                className={index === activeIndex ? "active" : ""}
                href={result.href}
                key={`${result.kind}:${result.key}`}
                onMouseEnter={() => {
                  setActiveIndex(index);
                  router.prefetch(result.href);
                }}
                role="option"
              >
                <span className={`public-search-icon kind-${result.kind}`}><Icon size={16} /></span>
                <span className="public-search-copy">
                  <strong>{result.kind === "mint" ? shortIdentifier(result.label) : result.label}</strong>
                  <small>{result.description || "Published entity"} · {formatCount(result.mentionCount)} mentions</small>
                </span>
                <span className="public-search-kind">{kindLabel(result.kind)}</span>
              </Link>
            );
          }) : !loading ? (
            <div className="public-search-empty">
              <strong>{unavailable ? "Search is temporarily unavailable" : "No results found"}</strong>
              <span>{unavailable ? "You can still open a $ticker, token address, @account or DALPHA link." : "Check the ticker, mint, or account spelling."}</span>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

const SOLANA_MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

function searchTerm(value: string) {
  return directPath(value)?.identifier ?? value.trim();
}

function directNavigationResult(value: string): SearchResult | null {
  const parsed = directPath(value);
  if (!parsed) return null;
  const kind = parsed.kind === "accounts" ? "account" : parsed.kind === "ticker" ? "ticker" : "mint";
  const href = parsed.kind === "accounts"
    ? `/accounts/${encodeURIComponent(parsed.identifier.replace(/^@/, ""))}`
    : parsed.kind === "ticker"
      ? `/ticker/${encodeURIComponent(parsed.identifier.replace(/^\$/, "").toUpperCase())}`
      : `/tokens/${encodeURIComponent(parsed.identifier)}`;
  return {
    kind,
    key: parsed.identifier,
    label: kind === "account" ? `@${parsed.identifier.replace(/^@/, "")}` : parsed.identifier,
    href,
    description: "Open exact dossier",
    mentionCount: 0,
  };
}

function directPath(value: string): { kind: "tokens" | "ticker" | "accounts"; identifier: string } | null {
  const raw = value.trim();
  let path = raw;
  try {
    path = new URL(raw).pathname;
  } catch {
    // The input can be an identifier or a relative DALPHA path.
  }
  const normalized = path.replace(/^\/+/, "");
  const match = normalized.match(/^(tokens|ticker|accounts)\/([^/?#]+)/i);
  if (match) {
    return {
      kind: match[1].toLowerCase() as "tokens" | "ticker" | "accounts",
      identifier: decodeURIComponent(match[2]),
    };
  }
  if (SOLANA_MINT.test(raw)) return { kind: "tokens", identifier: raw };
  if (/^@[A-Za-z0-9_]{1,32}$/.test(raw)) return { kind: "accounts", identifier: raw.slice(1) };
  if (/^\$[A-Za-z][A-Za-z0-9_]{0,19}$/.test(raw)) return { kind: "ticker", identifier: raw.slice(1) };
  return null;
}

function dedupe(results: SearchResult[]) {
  return results.filter(
    (result, index) => results.findIndex((candidate) => candidate.href === result.href) === index,
  );
}

function shortIdentifier(value: string) {
  return value.length > 22 ? `${value.slice(0, 10)}…${value.slice(-8)}` : value;
}

function formatCount(value: number) {
  return new Intl.NumberFormat("en-US").format(Math.max(0, Number(value) || 0));
}

function kindLabel(kind: SearchResult["kind"]) {
  if (kind === "ticker") return "TICKER";
  if (kind === "mint") return "CONTRACT";
  return "ACCOUNT";
}
