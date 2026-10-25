import { FiUser, FiSettings, FiShield, FiHelpCircle, FiLock, FiCamera } from "react-icons/fi";
import { NAV_LINKS } from "../../constants";

/**
 * Pages where a visitor is signing in / up. The navbar shows ONLY the
 * logo + Login + Join Now here — nothing that distracts from the form.
 */
const AUTH_PAGES = ["/login", "/register", "/register-worker", "/forgot-password", "/reset-password", "/verify-email"];

export function isAuthPagePath(pathname = "") {
  return AUTH_PAGES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

const SERVICES_LINK = NAV_LINKS.find((l) => l.label === "Services");

/**
 * Navbar links per role. A logged-in person only sees what they need to
 * DO things (customer: order services; worker: jobs/earnings). The
 * general pages (About, Blog, Contact, How it works) move into the
 * profile menu — see ProfileMenu's "More" section.
 *
 * Hash links ("/user/dashboard#bookings") are scrolled to by the
 * dashboards' existing useHashScroll.
 */
const ROLE_LINKS = {
  user: [
    SERVICES_LINK, // dropdown: Electrician, Plumber, ... All Services
    { label: "Browse Workers", href: "/workers/search" },
    { label: "My Bookings", href: "/user/dashboard#bookings" },
    { label: "Help", href: "/complaints" },
  ],
  worker: [
    { label: "Dashboard", href: "/worker/dashboard" },
    { label: "My Jobs", href: "/worker/dashboard#jobs" },
    { label: "Earnings", href: "/worker/dashboard#earnings" },
    { label: "Reviews", href: "/worker/dashboard#profile" },
    { label: "Help", href: "/complaints" },
  ],
  admin: [
    { label: "Dashboard", href: "/admin/dashboard" },
    { label: "Bookings", href: "/admin/bookings" },
    { label: "Complaints", href: "/admin/complaints" },
  ],
  super_admin: [
    { label: "Dashboard", href: "/super-admin/dashboard" },
    { label: "Bookings", href: "/admin/bookings" },
    { label: "Complaints", href: "/admin/complaints" },
  ],
};

export function getNavLinks({ role, isAuthenticated }) {
  // Visitors: the full public menu (incl. "For Workers").
  if (!isAuthenticated) return NAV_LINKS;
  return ROLE_LINKS[role] || [];
}

/** General pages a logged-in person can still reach from the profile menu. */
export const MORE_LINKS = [
  { label: "About Us", href: "/about" },
  { label: "How It Works", href: "/#how-it-works" },
  { label: "Blog", href: "/blog" },
  { label: "Contact Us", href: "/contact" },
];

/**
 * What a worker sees in the phone menu (opened from their avatar in the
 * header). Kept to the things a worker actually needs: their profile and
 * its edit screen, account settings, document verification, help, and
 * password. Overview / Earnings live in the bottom tab bar; Jobs and the
 * profile records are reached from the Overview and Profile screens.
 */
export const WORKER_MOBILE_MENU = [
  { label: "Profile", href: "/worker/dashboard#profile", icon: FiUser },
  { label: "Settings", href: "/account/settings", icon: FiSettings },
  { label: "My work", href: "/worker/dashboard#work", icon: FiCamera },
  { label: "Verify documents", href: "/worker/verification", icon: FiShield },
  { label: "Help", href: "/complaints", icon: FiHelpCircle },
  { label: "Change password", href: "/account/change-password", icon: FiLock },
];

/** "Deendyal Kumar" -> "DK". */
export function getInitials(name) {
  if (!name) return "?";
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

/** Paths the desktop (information-only) site does not offer. */
const INFO_SITE_HIDDEN = ["/login", "/register", "/register-worker", "/workers/search", "/blog"];

/**
 * Desktop is an information site: drop links to sign-in, sign-up, booking and
 * pages it does not have, and keep only information links inside dropdowns.
 */
export function toInfoLinks(links) {
  const hidden = (href) =>
    INFO_SITE_HIDDEN.some((p) => href === p || href.startsWith(`${p}/`) || href.startsWith(`${p}?`));
  return links
    .filter((link) => !hidden(link.href))
    .map((link) =>
      link.children
        ? { ...link, children: link.children.filter((c) => !hidden(c.href)) }
        : link
    );
}
