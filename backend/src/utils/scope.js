/**
 * ============================================================
 * ADMIN CITY-SCOPE HELPERS
 * ============================================================
 *
 * An admin's reach is limited to `adminProfile.managedCities`.
 * super_admin always has global access.
 *
 * Design decision (documented, not silently invented — see
 * project README/handoff notes): an admin with an EMPTY
 * `managedCities` array is treated as having been assigned no
 * cities yet, i.e. NO access, rather than global access. Global
 * access for admins is not something the existing codebase
 * implemented anywhere, so we don't invent it here. If the
 * product actually wants "empty = global for admins", that is a
 * one-line change in `canManageCity` / `cityScopeFilter` below —
 * keeping it centralized here means it only has to change once.
 * ============================================================
 */

/**
 * Can this user (admin or super_admin) manage resources tied to `city`?
 */
export function canManageCity(user, city) {
  if (!user) return false;
  if (user.role === "super_admin") return true;
  if (user.role !== "admin") return false;
  if (!city) return false;

  const managedCities = user.adminProfile?.managedCities || [];
  return managedCities.includes(city);
}

/**
 * Builds a Mongo filter fragment that restricts a query to the
 * requesting admin's managed cities. super_admin gets `{}` (no
 * restriction). `fieldPath` lets callers point at the right field,
 * e.g. "city" for Booking, "workerProfile.city" for User/worker docs.
 *
 *   const filter = { role: "worker", ...cityScopeFilter(req.user, "workerProfile.city") };
 */
export function cityScopeFilter(user, fieldPath = "city") {
  if (!user || user.role === "super_admin") {
    return {};
  }

  const managedCities = user.adminProfile?.managedCities || [];

  // No cities assigned yet → scope to nothing rather than everything.
  return { [fieldPath]: { $in: managedCities } };
}
