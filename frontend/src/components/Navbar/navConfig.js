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
