/**
 * Reverse geocoding: turns GPS coordinates into a readable area + city.
 *
 * Uses OpenStreetMap Nominatim, which needs no API key. Its usage policy
 * asks for light traffic only, so for production move this to a paid
 * provider (Google Maps Geocoding, Mapbox) behind the backend.
 */
export async function reverseGeocode(lat, lng, signal) {
  const url =
    "https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=16&addressdetails=1" +
    `&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&accept-language=en`;

  // Never wait forever for the name: the caller saves the coordinates without it.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  const onOuterAbort = () => controller.abort();
  signal?.addEventListener("abort", onOuterAbort);
  let res;
  try {
    res = await fetch(url, { headers: { Accept: "application/json" }, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onOuterAbort);
  }
  if (!res.ok) throw new Error("Reverse geocoding failed");

  const data = await res.json();
  const a = data.address || {};

  const area = a.neighbourhood || a.suburb || a.quarter || a.city_district || a.road || "";
  const city = a.city || a.town || a.village || a.state_district || a.county || "";

  return { area, city, display: data.display_name || "" };
}
