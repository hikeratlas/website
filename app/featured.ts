// The homepage's featured park and hike: from a hand-picked list of
// showcase parks, the day's (see chooseShowcase: parks near the visitor,
// by Cloudflare's guess at where they are, on alternate days); and that
// park's best moderate hike. Read from the live routes build, as the hike
// pages are, so the counts and routes are always the current ones.
import { TILES_ROOT } from '~/build';
import { hikeEntries, hikesPath, indexUrl, parkDoc, parkReports, regionsUrl, type BundleIndex, type Regions, type Route } from '~/hikes';
import { parkHikes, picks, timeLabel, type Difficulty } from '~/park';

// Well-known parks with plenty of hikes (25+), across both countries: their
// regions.json paths, and short names for the homepage's park switcher.
export const SHOWCASE: [string, string][] = [
  ['canada/alberta/banff-national-park', 'Banff'],
  ['canada/alberta/jasper-national-park', 'Jasper'],
  ['canada/british-columbia/yoho-national-park', 'Yoho'],
  ['canada/british-columbia/kootenay-national-park', 'Kootenay'],
  ['canada/british-columbia/garibaldi-provincial-park', 'Garibaldi'],
  ['canada/british-columbia/golden-ears-provincial-park', 'Golden Ears'],
  ['canada/british-columbia/e-c-manning-provincial-park', 'Manning'],
  ['canada/british-columbia/strathcona-provincial-park', 'Strathcona'],
  ['canada/british-columbia/mount-robson-provincial-park', 'Mount Robson'],
  ['canada/ontario/algonquin-provincial-park', 'Algonquin'],
  ['canada/ontario/killarney-provincial-park', 'Killarney'],
  ['canada/quebec/parc-national-du-mont-tremblant', 'Mont-Tremblant'],
  ['canada/new-brunswick/fundy-national-park', 'Fundy'],
  ['canada/nova-scotia/cape-breton-highlands-national-park', 'Cape Breton'],
  ['canada/newfoundland-and-labrador/gros-morne-national-park', 'Gros Morne'],
  ['united-states/washington/mount-rainier-national-park', 'Mount Rainier'],
  ['united-states/washington/olympic-national-park', 'Olympic'],
  ['united-states/california/yosemite-national-park', 'Yosemite'],
  ['united-states/california/sequoia-national-park', 'Sequoia'],
  ['united-states/california/joshua-tree-national-park', 'Joshua Tree'],
  ['united-states/utah/zion-national-park', 'Zion'],
  ['united-states/utah/bryce-canyon-national-park', 'Bryce Canyon'],
  ['united-states/arizona/grand-canyon-national-park', 'Grand Canyon'],
  ['united-states/wyoming/grand-teton-national-park', 'Grand Teton'],
  ['united-states/montana/waterton-glacier-international-peace-park', 'Waterton-Glacier'],
  ['united-states/colorado/rocky-mountain-national-park', 'Rocky Mountain'],
  ['united-states/north-carolina/great-smoky-mountains-national-park', 'Great Smokies'],
  ['united-states/virginia/shenandoah-national-park', 'Shenandoah'],
  ['united-states/new-hampshire/white-mountain-national-forest', 'White Mountains'],
  ['united-states/new-york/adirondack-park', 'Adirondacks'],
  ['united-states/maine/acadia-national-park', 'Acadia'],
];

// The featured hike: the best easy or moderate one, if it scores this share
// of the park's best.
const APPROACHABLE_WITHIN = 0.7;

// A showcase park this close (km, centre to centre) counts as near.
const NEAR_KM = 500;

export interface Featured {
  near: boolean;
  // The cards' pictures, rendered for this build (BundleIndex.home), else
  // null, and they're drawn live.
  images: { park: string; hike: string } | null;
  // The showcase parks (their short names), which one this is, and whether
  // it was asked for (?showcase=N), for the homepage's park switcher.
  showcase: { index: number; names: string[]; asked: boolean };
  park: {
    name: string;
    slug: string; // its regions.json slug, naming its pictures
    region: string;
    path: string;
    counts: [number, string][];
    starts: { tag: string; title: string; km: number }[]; // its picks to start with
    ids: string[]; // its OSM ids (a park mapped twice has several), for its outline on the map
    bounds: [number, number, number, number]; // its box (w, s, e, n)
  };
  hike: {
    title: string;
    path: string;
    from: string;
    km: number;
    gain: number;
    time: string;
    shape: string; // in words (shapeWords)
    diff: Difficulty;
    sac: number;
    landcover: [string, number][];
    passes: string[];
    reports: number;
    bounds: [number, number, number, number]; // its line's box (w, s, e, n)
    coords: [number, number][]; // its line, thinned, for its elevation profile
    km_total: number;
    // What it passes, in order, numbered, with where in the line's box.
    along: { n: number; name: string; kind: string; km: number; at: [number, number] }[];
  };
}

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const r = await fetch(url, { cf: { cacheTtl: 300 } } as RequestInit);
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

function km(a: [number, number], b: [number, number]): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((b[1] - a[1]) * rad) / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(((b[0] - a[0]) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

// Lines scaled together into a w x h box (longitude scaled by latitude), as
// SVG points, each thinned to about `n` points. The box fits `frame`'s
// points (default: all of them) between the `trim` and 1 - `trim` quantiles,
// grown by `grow` on each side: a park's outlying parcels (Acadia's Schoodic
// and islands) run off the edge instead of shrinking the rest to a corner.
export function fit(lines: [number, number][][], w: number, h: number, opts: { pad?: number; n?: number; trim?: number; frame?: [number, number][][]; grow?: number } = {}): string[] {
  const { pad = 12, n = 60, trim = 0, grow = 0 } = opts;
  const pts = (opts.frame ?? lines).flat();
  if (!pts.length) return [];
  const k = Math.cos((pts[0][1] * Math.PI) / 180);
  const q = (v: number[], f: number) => { const s = [...v].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.max(0, Math.round(f * (s.length - 1))))]; };
  const xs = pts.map(([x]) => x * k), ys = pts.map(([, y]) => -y);
  let x0 = q(xs, trim), x1 = q(xs, 1 - trim), y0 = q(ys, trim), y1 = q(ys, 1 - trim);
  const gx = (x1 - x0) * grow, gy = (y1 - y0) * grow;
  x0 -= gx; x1 += gx; y0 -= gy; y1 += gy;
  const sc = Math.min((w - 2 * pad) / Math.max(x1 - x0, 1e-9), (h - 2 * pad) / Math.max(y1 - y0, 1e-9));
  const dx = (w - (x1 - x0) * sc) / 2, dy = (h - (y1 - y0) * sc) / 2;
  return lines.map((line) => {
    const step = Math.max(1, Math.floor(line.length / n));
    return line.filter((_, i) => i % step === 0 || i === line.length - 1)
      .map(([x, y]) => `${((x * k - x0) * sc + dx).toFixed(1)},${((-y - y0) * sc + dy).toFixed(1)}`).join(' ');
  });
}

// The box around most of the points (between the trim and 1 - trim
// quantiles), as [w, s, e, n].
function trimmedBox(pts: [number, number][], trim: number): [number, number, number, number] {
  const q = (v: number[], f: number) => { const s = [...v].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.max(0, Math.round(f * (s.length - 1))))]; };
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return [q(xs, trim), q(ys, trim), q(xs, 1 - trim), q(ys, 1 - trim)];
}

const thin = (line: [number, number][], n: number) => {
  const step = Math.max(1, Math.floor(line.length / n));
  return line.filter((_, i) => i % step === 0 || i === line.length - 1);
};

// The showcase park to feature on `day` for a visitor at `at` ([lon, lat],
// if known), and whether it's near them. With showcase parks within NEAR_KM,
// days alternate between those nearby parks, in turn, nearest first, and the
// rotation through all of them; with none, it's the rotation every day.
export function chooseShowcase<P extends { mid: [number, number] }>(parks: P[], at: [number, number] | null, day: number): { park: P; near: boolean } {
  const wrap = (i: number, n: number) => ((i % n) + n) % n;
  const dist = (p: P) => (at ? km(at, p.mid) : Infinity);
  const nearby = parks.filter((p) => dist(p) <= NEAR_KM).sort((a, b) => dist(a) - dist(b));
  if (!nearby.length) return { park: parks[wrap(day, parks.length)], near: false };
  const turn = Math.floor(day / 2);
  if (wrap(day, 2) === 0) return { park: nearby[wrap(turn, nearby.length)], near: true };
  const park = parks[wrap(turn, parks.length)];
  return { park, near: dist(park) <= NEAR_KM };
}

// at: the visitor's [lon, lat], if known; day: which day it is, for the
// rotation.
// showcase: which showcase park to feature (the homepage's ?showcase=N), else
// null to choose.
export async function featured(build: string, at: [number, number] | null, day: number, showcase: number | null = null): Promise<Featured | null> {
  const [regions, index] = await Promise.all([getJson<Regions>(regionsUrl(build)), getJson<BundleIndex>(indexUrl(build))]);
  if (!regions || !index) return null;
  // Alphabetical, by short name, as the switcher lists them.
  const parks = [...SHOWCASE].sort((a, b) => a[1].localeCompare(b[1])).flatMap(([path, short]) => {
    const [c, s, a] = path.split('/');
    const country = regions.countries.find((x) => x.slug === c);
    const state = country?.states.find((x) => x.slug === s);
    const area = state?.areas.find((x) => x.slug === a);
    return area?.bbox ? [{ path, short, state: state!.name, area, mid: [(area.bbox[0] + area.bbox[2]) / 2, (area.bbox[1] + area.bbox[3]) / 2] as [number, number] }] : [];
  });
  if (!parks.length) return null;
  const wrap = (i: number) => ((i % parks.length) + parks.length) % parks.length;
  const chosen = showcase !== null ? { park: parks[wrap(showcase)], near: false } : chooseShowcase(parks, at, day);
  const pick = chosen.park;

  const [doc, reports] = await Promise.all([
    parkDoc(build, index, pick.area.id).catch(() => null),
    parkReports(build, index, pick.area.id).catch(() => null),
  ]);
  if (!doc || !doc.day_hikes.length) return null;
  const hikes = parkHikes(doc, reports);
  // The best approachable hike (easy or moderate) that's among the park's
  // good ones (APPROACHABLE_WITHIN of its best), else the best.
  const byScore = [...hikes].sort((a, b) => b.score - a.score);
  const h = byScore.find((x) => (x.diff === 'Easy' || x.diff === 'Moderate') && x.score >= APPROACHABLE_WITHIN * byScore[0].score) ?? byScore[0];
  const entry = hikeEntries(doc).find((e) => e.id === h.id);
  const parkPath = hikesPath(pick.path.split('/'));
  const counts: [number, string][] = ([
    [doc.day_hikes.length, 'day hike'],
    [doc.base_camps.length, 'base camp'],
    [doc.point_to_points.length + (doc.see_also ?? []).length, 'multi-day trip'],
    [(doc.stops ?? []).length, 'quick stop'],
  ] as [number, string][]).filter(([n]) => n > 0);
  const slug = pick.path.split('/').pop()!;
  const home = index.home && /^[\w.-]+$/.test(index.home) ? `${TILES_ROOT}/routes/${build}/${index.home}/${slug}` : null;
  return {
    near: chosen.near,
    images: home ? { park: `${home}-park.jpg`, hike: `${home}-hike.jpg` } : null,
    showcase: { index: parks.indexOf(pick), names: parks.map((x) => x.short), asked: showcase !== null },
    park: {
      name: doc.park?.name ?? pick.area.name,
      slug,
      region: pick.state,
      path: parkPath,
      counts,
      ids: [...new Set([pick.area.id, ...(pick.area.ids ?? []), String(doc.park?.id ?? '')].filter(Boolean))],
      // The park's own box (regions.json's), so its outline is all in view:
      // its routes' box left most of Algonquin out (they're along Highway 60).
      bounds: pick.area.bbox!,
      starts: picks(hikes).map((p) => ({ tag: p.tag, title: hikeEntries(doc).find((e) => e.id === p.hike.id)?.title ?? p.hike.title, km: p.hike.route.km })),
    },
    hike: {
      title: entry?.title ?? h.title,
      path: entry ? `${parkPath}/${entry.slug}` : parkPath,
      from: h.from,
      km: h.route.km,
      gain: h.route.gain,
      time: timeLabel(h.hours, h.route),
      shape: h.shape,
      diff: h.diff,
      sac: h.route.max_sac ?? 0,
      landcover: h.route.landcover,
      passes: h.features,
      reports: h.reports,
      bounds: trimmedBox(h.route.line, 0),
      coords: thin(h.route.line, 300),
      km_total: h.route.km,
      along: alongPoints(h.route),
    },
  };
}

// A route's numbered features (routes' "along", from builds after
// hikeratlas/routes#170): at most 6, unnamed ones and repeats left out.
function alongPoints(r: Route): Featured['hike']['along'] {
  const seen = new Set<string>();
  return (r.along ?? []).filter(([, n]) => n && !/^unnamed$/i.test(n) && !seen.has(n) && !!seen.add(n)).slice(0, 6)
    .map(([kind, name, km, at], i) => ({ n: i + 1, name, kind, km, at }));
}
