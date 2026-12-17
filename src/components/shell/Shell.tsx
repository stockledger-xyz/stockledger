"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import { BRAND, TOKEN } from "@/config/brand";
import { NAV_GROUPS, type NavItem } from "@/components/shell/nav";
import { Wordmark } from "@/components/shell/Mark";
import { NavWallet } from "@/components/wallet/WalletButton";
import { useFocusTrap } from "@/components/site/useFocusTrap";
import { CloseIcon, CopyIcon, CheckIcon, MenuIcon, SearchIcon, BoltIcon } from "@/components/site/Icons";
import { Coin } from "@/components/ui/Coin";

export type ShellStock = { symbol: string; company: string; a: string; hasLogo: boolean };

const ICON: Record<NavItem["icon"], React.ReactNode> = {
  home: <path d="M2.5 7.5L8 3l5.5 4.5V13a.5.5 0 0 1-.5.5h-3v-4H6v4H3a.5.5 0 0 1-.5-.5z" />,
  board: <path d="M2.5 3h11v10h-11zM2.5 6.5h11M6 6.5V13" />,
  clock: <><circle cx="8" cy="8" r="5.5" /><path d="M8 5v3l2 1.5" /></>,
  proof: <path d="M8 1.8l5 2v4c0 3.2-2.2 5.4-5 6.4-2.8-1-5-3.2-5-6.4v-4zM5.8 8l1.6 1.6L10.4 6.6" />,
  book: <path d="M3 2.5h7.5a2 2 0 0 1 2 2v9H5a2 2 0 0 1-2-2zM3 11.5a2 2 0 0 1 2-2h7.5M6 5h4" />,
  method: <path d="M4 2.5h8M4 13.5h8M5 2.5c0 3 6 3.5 6 5.5s-6 2.5-6 5.5M11 2.5c0 3-6 3.5-6 5.5" />,
  road: <path d="M5 2l-2 12M11 2l2 12M8 3v2M8 7.5v2M8 12v2" />,
  token: <><circle cx="8" cy="8" r="5.5" /><path d="M9.8 6.2c-.3-.6-1-1-1.8-1-1 0-1.8.6-1.8 1.4 0 1.9 3.8 1 3.8 2.9 0 .8-.8 1.4-1.9 1.4-.8 0-1.6-.4-1.9-1M8 4v1.2M8 10.8V12" /></>,
  api: <path d="M5.5 4.5L2 8l3.5 3.5M10.5 4.5L14 8l-3.5 3.5" />,
  stock: <path d="M2.5 12.5l3.5-4 3 2.5 4.5-6" />,
};

function NavIcon({ name }: { name: NavItem["icon"] }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICON[name]}
    </svg>
  );
}

function CaYellow() {
  const [done, setDone] = useState(false);
  const live = TOKEN.isLive;
  return (
    <div className="sl-pill-yellow" data-testid="ca-pill">
      <span className="shrink-0">{BRAND.symbol} contract</span>
      <span className="sl-mono min-w-0 truncate">{live ? BRAND.ca : "TBA"}</span>
      {live ? (
        <button
          type="button"
          className="chip inline-flex items-center gap-1"
          aria-label="Copy token address"
          onClick={() => navigator.clipboard?.writeText(BRAND.ca).then(() => (setDone(true), setTimeout(() => setDone(false), 1500)))}
        >
          {done ? <CheckIcon size={11} /> : <CopyIcon size={11} />} {done ? "COPIED" : "COPY"}
        </button>
      ) : (
        <span className="chip" title="The $STLG token has not launched; there is no address to copy yet.">
          NOT LAUNCHED
        </span>
      )}
    </div>
  );
}

function Sidebar({ stocks, open, onClose }: { stocks: ShellStock[]; open: boolean; onClose: () => void }) {
  const path = usePathname();
  const box = useRef<HTMLElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  useFocusTrap(box, open, onClose);
  // Fade masks follow the scroll position (MOTION 9).
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const on = () => {
      el.style.setProperty("--fade-t", `${Math.min(24, el.scrollTop)}px`);
      el.style.setProperty("--fade-b", `${Math.min(24, el.scrollHeight - el.clientHeight - el.scrollTop)}px`);
    };
    on();
    el.addEventListener("scroll", on, { passive: true });
    return () => el.removeEventListener("scroll", on);
  }, []);
  const current = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`));
  return (
    <aside ref={box} className={`sl-side ${open ? "open" : ""}`} aria-label="Site sections" data-testid="sidebar">
      {open ? (
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <Wordmark compact />
          <button type="button" className="sl-iconbtn" aria-label="Close menu" onClick={onClose}>
            <CloseIcon size={16} />
          </button>
        </div>
      ) : null}
      <div ref={scroller} className="sl-side-scroll">
        {NAV_GROUPS.slice(0, 1).map((g) => (
          <Group key={g.label} label={g.label} items={g.items} current={current} onPick={onClose} />
        ))}
        <p className="sl-cap">Largest supply</p>
        {stocks.slice(0, 8).map((s) => (
          <Link key={s.a} href={`/stock/${s.symbol}`} className="sl-item" aria-current={path === `/stock/${s.symbol}` ? "page" : undefined} onClick={onClose}>
            <Coin symbol={s.symbol} hasLogo={s.hasLogo} size={18} />
            <span className="truncate">{s.company}</span>
          </Link>
        ))}
        {NAV_GROUPS.slice(1).map((g) => (
          <Group key={g.label} label={g.label} items={g.items} current={current} onPick={onClose} />
        ))}
      </div>
      <div className="sl-side-foot">
        <div>
          <p className="flex items-center gap-2 text-[16px] font-medium">
            <BoltIcon size={16} className="text-accent" /> Rebuild a day
          </p>
          <p className="mt-1 text-[12px] leading-[19.5px] text-ink3">Add up a stock&apos;s mints and burns from the chain in your browser and check them against its supply. No wallet.</p>
          <Link href="/#rebuild" className="sl-blue mt-3 w-full" onClick={onClose}>
            Run it now →
          </Link>
        </div>
        <CaYellow />
      </div>
    </aside>
  );
}

function Group({ label, items, current, onPick }: { label: string; items: NavItem[]; current: (h: string) => boolean; onPick: () => void }) {
  return (
    <>
      <p className="sl-cap">{label}</p>
      {items.map((it) =>
        it.href.startsWith("/api") ? (
          <a key={it.href} href={it.href} className="sl-item">
            <NavIcon name={it.icon} />
            {it.label}
          </a>
        ) : (
          <Link key={it.href} href={it.href} className="sl-item" aria-current={current(it.href) ? "page" : undefined} onClick={onPick}>
            <NavIcon name={it.icon} />
            {it.label}
          </Link>
        ),
      )}
    </>
  );
}

function SearchDialog({ stocks, onClose }: { stocks: ShellStock[]; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const router = useRouter();
  useFocusTrap(box, true, onClose);
  const hits = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return stocks.slice(0, 8);
    return stocks
      .filter((x) => x.symbol.toLowerCase().includes(s) || x.company.toLowerCase().includes(s) || x.a === s)
      .sort((a, b) => Number(b.symbol.toLowerCase() === s) - Number(a.symbol.toLowerCase() === s))
      .slice(0, 12);
  }, [q, stocks]);
  const go = (x: ShellStock) => {
    onClose();
    router.push(`/stock/${x.symbol}`);
  };
  return createPortal(
    <div className="sl-modal" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} className="sl-modal-box" role="dialog" aria-modal="true" aria-label="Search stock tokens" data-testid="search-dialog">
        <div className="flex items-center gap-3 border-b border-line px-4">
          <SearchIcon size={16} className="text-muted" />
          <input
            autoFocus
            value={q}
            onChange={(e) => (setQ(e.target.value), setSel(0))}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setSel((v) => Math.min(hits.length - 1, v + 1));
              }
              if (e.key === "ArrowUp") {
                e.preventDefault();
                setSel((v) => Math.max(0, v - 1));
              }
              if (e.key === "Enter" && hits[sel]) go(hits[sel]);
            }}
            placeholder="Ticker, company or token address"
            aria-label="Ticker, company or token address"
            className="h-12 flex-1 bg-transparent text-[15px] outline-none"
          />
          <button type="button" className="sl-iconbtn" aria-label="Close search" onClick={onClose}>
            <CloseIcon size={14} />
          </button>
        </div>
        <ul className="max-h-[60vh] overflow-auto p-2" role="listbox">
          {hits.length ? (
            hits.map((x, i) => (
              <li key={x.a} role="option" aria-selected={i === sel}>
                <button type="button" onMouseEnter={() => setSel(i)} onClick={() => go(x)} className={`flex w-full items-center gap-3 rounded-md px-3 py-2 text-left ${i === sel ? "bg-tint" : ""}`}>
                  <Coin symbol={x.symbol} hasLogo={x.hasLogo} size={24} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-accent">{x.company}</span>
                    <span className="text-[12px] text-ink3">{x.symbol}</span>
                  </span>
                  <span className="sl-tag">Stock token</span>
                </button>
              </li>
            ))
          ) : (
            <li className="px-3 py-6 text-center text-[13px] text-ink3">No official stock token matches “{q}”. Only tokens Robinhood&apos;s factory deployed are listed.</li>
          )}
        </ul>
      </div>
    </div>,
    document.body,
  );
}

export function Shell({ stocks, children }: { stocks: ShellStock[]; children: React.ReactNode }) {
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const closeMenu = useCallback(() => setMenu(false), []);
  const closeSearch = useCallback(() => setSearch(false), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearch(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <>
      <header className="sl-top" data-testid="topbar">
        <button type="button" className="sl-iconbtn lg:hidden" aria-label="Open menu" aria-expanded={menu} onClick={() => setMenu(true)} data-testid="menu-button">
          <MenuIcon size={20} />
        </button>
        <Link href="/" aria-label={`${BRAND.name} home`} className="shrink-0">
          <Wordmark />
        </Link>
        <button type="button" className="sl-search" onClick={() => setSearch(true)} data-testid="search-open">
          <SearchIcon size={16} />
          <span className="min-w-0 flex-1 truncate">Search a stock token, ticker or address…</span>
          <span className="sl-kbd hidden sm:inline">⌘ + K</span>
        </button>
        <nav className="sl-toplinks" aria-label="Primary">
          <Link href="/method" className="sl-toplink hide-sm max-xl:hidden">
            Method
          </Link>
          <Link href="/evidence" className="sl-toplink hide-sm max-xl:hidden">
            Evidence <span className="sl-badge">ON-CHAIN</span>
          </Link>
          <Link href="/token" className="sl-toplink hide-sm max-lg:hidden">
            {BRAND.symbol}{TOKEN.isLive ? null : <> <span className="sl-badge">TBA</span></>}
          </Link>
          <NavWallet label="Connect wallet" className="sl-navconnect" />
        </nav>
      </header>
      {menu ? <div className="sl-drawer-back lg:hidden" onClick={closeMenu} /> : null}
      <Sidebar stocks={stocks} open={menu} onClose={closeMenu} />
      {search ? <SearchDialog stocks={stocks} onClose={closeSearch} /> : null}
      <div className="sl-main">{children}</div>
    </>
  );
}
