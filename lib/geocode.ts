/**
 * Geo provider layer (server only). Today: Photon (OpenStreetMap data) for geocoding and the OSRM
 * public router for driving directions. Everything the UI needs goes through these three functions,
 * so swapping in Google Maps / Mapbox / a self-hosted OSRM is a change to this file only.
 */

const UA = "JeevRaksha/1.0 (animal rescue platform)";
const TIMEOUT_MS = 7000;

export interface Place {
  label: string;
  short: string;
  lat: number;
  lng: number;
  kind: string;
}

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: Record<string, string | undefined>;
}

function describe(p: Record<string, string | undefined>): { label: string; short: string } {
  const street = [p.housenumber, p.street].filter(Boolean).join(" ");
  const first = p.name && p.name !== p.street ? p.name : street || p.name || "";
  const area = [p.district ?? p.locality, p.city ?? p.county, p.state].filter((x, i, a) => x && a.indexOf(x) === i);
  const short = [first, area[0]].filter(Boolean).join(", ") || p.country || "Unnamed place";
  const label = [first, street && street !== first ? street : "", ...area, p.postcode, p.country].filter((x, i, a) => x && a.indexOf(x) === i).join(", ");
  return { label, short };
}

function toPlace(f: PhotonFeature): Place {
  const d = describe(f.properties);
  return { ...d, lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0], kind: f.properties.osm_value ?? f.properties.type ?? "place" };
}

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!r.ok) throw new Error(`upstream ${r.status}`);
  return (await r.json()) as T;
}

export async function searchPlaces(q: string, bias?: { lat: number; lng: number }): Promise<Place[]> {
  const params = new URLSearchParams({ q, limit: "6", lang: "en" });
  if (bias) {
    params.set("lat", String(bias.lat));
    params.set("lon", String(bias.lng));
  }
  const d = await getJson<{ features: PhotonFeature[] }>(`https://photon.komoot.io/api/?${params}`);
  return d.features.map(toPlace);
}

export async function reverseGeocode(lat: number, lng: number): Promise<Place | null> {
  const d = await getJson<{ features: PhotonFeature[] }>(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}&lang=en`);
  return d.features[0] ? toPlace(d.features[0]) : null;
}

export interface RouteResult {
  distanceKm: number;
  durationMin: number;
  /** GeoJSON LineString coordinates [lng, lat][] */
  geometry: [number, number][];
}

export async function drivingRoute(from: { lat: number; lng: number }, to: { lat: number; lng: number }): Promise<RouteResult | null> {
  const url = `https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`;
  const d = await getJson<{ code: string; routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] } }[] }>(url);
  const r = d.routes?.[0];
  if (d.code !== "Ok" || !r) return null;
  return { distanceKm: r.distance / 1000, durationMin: r.duration / 60, geometry: r.geometry.coordinates };
}
