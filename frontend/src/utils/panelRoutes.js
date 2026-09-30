/**
 * Admin / Super-admin routes render in "panel mode": compact navbar
 * (no landing-page links), no footer, sidebar layout. One shared
 * matcher so Navbar + MainLayout never disagree.
 */
export function isPanelPath(pathname = "") {
  return /^\/(admin|super-admin)(\/|$)/.test(pathname);
}
