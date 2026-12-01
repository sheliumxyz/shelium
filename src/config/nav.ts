import { BRAND } from "@/config/brand";

export const NAV = [
  { href: "/seal", label: "Seal" },
  { href: "/book", label: "Book" },
  { href: "/desk", label: "Desk" },
  { href: "/verify", label: "Verify" },
] as const;

export const NAV_MORE = [
  { href: "/escrow", label: "Escrow" },
  { href: "/method", label: "Method" },
  { href: "/api-docs", label: "API" },
  { href: "/token", label: BRAND.symbol },
] as const;

/** Every public route, for the sitemap. */
export const ROUTES = ["/", "/seal", "/book", "/desk", "/verify", "/escrow", "/method", "/api-docs", "/token"] as const;
