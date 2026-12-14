/* Sidebar groups (MAPPING.txt "SHELL"). Stocks in the "Largest supply" group come from the ledger at render time. */
export type NavItem = { href: string; label: string; icon: "home" | "board" | "clock" | "proof" | "book" | "method" | "road" | "token" | "api" | "stock" };

export const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: "Ledger",
    items: [
      { href: "/", label: "Supply Overview", icon: "home" },
      { href: "/board", label: "Supply Board", icon: "board" },
      { href: "/window", label: "Mint Window", icon: "clock" },
    ],
  },
  {
    label: "Proof",
    items: [
      { href: "/evidence", label: "Evidence", icon: "proof" },
      { href: "/readings", label: "On-chain Readings", icon: "book" },
      { href: "/method", label: "Method", icon: "method" },
    ],
  },
  {
    label: "Project",
    items: [
      { href: "/roadmap", label: "Roadmap", icon: "road" },
      { href: "/token", label: "Token", icon: "token" },
      { href: "/api/proof", label: "API proof (JSON)", icon: "api" },
    ],
  },
];
