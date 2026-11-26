import resortIndex from '../../docs/雪瞰_数据交接/首发数据/wanda-changbaishan/index.json';
import grid from '../../docs/雪瞰_数据交接/首发数据/wanda-changbaishan/terrain.grid.json';
import profiles from '../../docs/雪瞰_数据交接/首发数据/wanda-changbaishan/profiles.json';
import linesRaw from '../../docs/雪瞰_数据交接/首发数据/wanda-changbaishan/lines.geojson?raw';

const lines = JSON.parse(linesRaw);

export const DEG = Math.PI / 180;

/* ---------------- terrain: one shared metric grid per resort ---------------- */
const R = grid.earth_radius_m ?? 6371008.8;
const lat0 = grid.origin_lat * DEG;
const MX = R * DEG * Math.cos(lat0);
const MZ = R * DEG;
const X0 = (grid.pixel_center_lon - grid.origin_lon) * MX;
const Z0 = (grid.origin_lat - grid.pixel_center_lat) * MZ;
const DX = grid.longitude_step * MX;
const DZ = -grid.latitude_step * MZ;
const COLS = grid.columns, ROWS = grid.rows;
const REF = grid.reference_elevation_m;
const elev = grid.elevation_rows_m;

function heightAt(x, z) {
  const fx = (x - X0) / DX, fz = (z - Z0) / DZ;
  const c = Math.max(0, Math.min(COLS - 2, Math.floor(fx)));
  const r = Math.max(0, Math.min(ROWS - 2, Math.floor(fz)));
  const tx = Math.min(1, Math.max(0, fx - c));
  const tz = Math.min(1, Math.max(0, fz - r));
  const a = elev[r][c], b = elev[r][c + 1], d = elev[r + 1][c], e = elev[r + 1][c + 1];
  // The rendered DEM has two triangles per cell, joined from b to d.
  // Contact points and the piste overlay must use the same planes as the base mesh.
  return (tx + tz <= 1
    ? a + (b - a) * tx + (d - a) * tz
    : e + (d - e) * (1 - tx) + (b - e) * (1 - tz)) - REF;
}

let E_MIN = Infinity, E_MAX = -Infinity;
for (const row of elev) for (const v of row) { if (v < E_MIN) E_MIN = v; if (v > E_MAX) E_MAX = v; }

const terrain = {
  heightAt,
  X0, Z0, DX, DZ, COLS, ROWS, REF, elev,
  X_MIN: X0, X_MAX: X0 + DX * (COLS - 1),
  Z_MIN: Z0, Z_MAX: Z0 + DZ * (ROWS - 1),
  Y_MIN: E_MIN - REF, Y_MAX: E_MAX - REF,
  meta: {
    source: grid.source,
    crs: grid.crs,
    columns: COLS, rows: ROWS,
    nominal_resolution_m: grid.nominal_resolution_m,
    reference_elevation_m: REF,
    vertical_exaggeration: grid.vertical_exaggeration,
    origin_lon: grid.origin_lon, origin_lat: grid.origin_lat,
    axes: grid.world_axes,
  },
};

/* ---------------- binding: master IDs -> operator evidence -> OSM line -> profile ---------------- */
const profileById = new Map(profiles.features.map(f => [f.id, f]));
const lineById = new Map(lines.features.map(f => [f.properties.id, f]));
const liftById = new Map(resortIndex.lifts.map(l => [l.lift_id, l]));

export const SCENE_TRAILS = [
  { key: 'f2', trailId: 'wanda-changbaishan--xiaoshenshi', lineId: 'osm-way-669443687', liftId: 'wanda-changbaishan--lift-shenshi', color: 0x2e9e6b, css: 'f2' },
  { key: 'e1', trailId: 'wanda-changbaishan--baihu', lineId: 'osm-way-669443670', liftId: 'wanda-changbaishan--lift-baihu', color: 0xd5493f, css: 'e1' },
];

const SLOPE_NOTE = '坡度为基于高程剖面（Copernicus GLO-30 DSM 采样）的估算，非实测雪面坡度';
const UNVERIFIED = {
  trail_width_m: '待核',
  lift_connection: '待核',
  trail_switch: '待核',
  full_trail_extent: '待核',
};

const trails = SCENE_TRAILS.map(def => {
  const meta = resortIndex.trails.find(t => t.trail_id === def.trailId);
  const prof = profileById.get(def.lineId);
  const line = lineById.get(def.lineId);
  const pts = prof.world_xyz_m;
  const dist = prof.distance_m;
  const L = dist[dist.length - 1];
  const lift = liftById.get(def.liftId);
  const op = meta.operator_evidence;
  const drop = prof.start_elevation_m - prof.end_elevation_m;
  return {
    ...def, meta, prof, line, pts, dist, L, lift,
    code: op.website_code,
    label: op.label,
    name: meta.name,
    startElev: prof.start_elevation_m,
    endElev: prof.end_elevation_m,
    delivery: {
      trail_id: meta.trail_id,
      number: op.website_code,
      name: meta.name,
      difficulty: {
        official_label: op.label,
        categories: op.categories,
        recorded_in_master: meta.qoder_fields.difficulty_as_recorded,
        source_url: op.url,
        retrieved: op.retrieved,
        binding_method: op.binding_method,
      },
      coordinates: {
        frame: 'local metric: x east / y elevation minus reference / z south',
        origin_lon: profiles.origin_lon,
        origin_lat: profiles.origin_lat,
        reference_elevation_m: profiles.reference_elevation_m,
        line_id: def.lineId,
        line_source: 'OpenStreetMap',
        point_count: pts.length,
        points_world_m: pts,
      },
      profile: {
        distance_m: dist,
        elevation_m: prof.elevation_m,
        horizontal_length_m: prof.horizontal_length_m,
        vertical_drop_m: Math.round(drop * 100) / 100,
        start_elevation_m: prof.start_elevation_m,
        end_elevation_m: prof.end_elevation_m,
        slope_note: SLOPE_NOTE,
      },
      avg_slope_percent_est: Math.round(drop / L * 1000) / 10,
      master_fields: {
        length_m: meta.qoder_fields.length_m,
        vertical_m: meta.qoder_fields.vertical_m,
      },
      unverified: { ...UNVERIFIED },
      lift_ids: meta.qoder_fields.lift_ids,
      review_codes: meta.review_codes,
    },
  };
});

/* ---------------- along-line sampling (snow-scene integration point) ---------------- */
export function sampleTrail(tr, s, slopeWindow = 15) {
  const { dist, pts, prof } = tr;
  const ss = Math.max(0, Math.min(tr.L, s));
  let i = 0;
  while (i < dist.length - 2 && dist[i + 1] < ss) i++;
  const t = Math.min(1, Math.max(0, (ss - dist[i]) / Math.max(1e-6, dist[i + 1] - dist[i])));
  const a = pts[i], b = pts[i + 1];
  const e0 = prof.elevation_m[i], e1 = prof.elevation_m[i + 1];
  const w = slopeWindow;
  const sA = Math.max(0, ss - w), sB = Math.min(tr.L, ss + w);
  const eAt = q => {
    let j = 0;
    while (j < dist.length - 2 && dist[j + 1] < q) j++;
    const u = Math.min(1, Math.max(0, (q - dist[j]) / Math.max(1e-6, dist[j + 1] - dist[j])));
    return prof.elevation_m[j] * (1 - u) + prof.elevation_m[j + 1] * u;
  };
  const span = sB - sA || 1;
  return {
    distance_m: Math.round(ss * 100) / 100,
    x: Math.round((a[0] + (b[0] - a[0]) * t) * 100) / 100,
    y: Math.round((a[1] + (b[1] - a[1]) * t) * 100) / 100,
    z: Math.round((a[2] + (b[2] - a[2]) * t) * 100) / 100,
    elevation_m: Math.round((e0 + (e1 - e0) * t) * 100) / 100,
    slope_percent_est: Math.round((eAt(sA) - eAt(sB)) / span * 1000) / 10,
    slope_note: SLOPE_NOTE,
  };
}

/* ---------------- inventory of every researched trail: what is missing ---------------- */
const inventory = resortIndex.trails.map(t => {
  const op = t.operator_evidence;
  const hasLine = t.line_ids.length > 0;
  const hasElev = t.line_ids.some(id => profileById.has(id));
  const hasDiff = !!op;
  const missing = [];
  if (!hasLine) missing.push('缺线位');
  if (!hasElev) missing.push('缺高程');
  if (!hasDiff) missing.push('缺难度出处');
  return {
    trail_id: t.trail_id,
    name: t.name,
    number_operator: op ? op.website_code : null,
    number_qoder: t.qoder_fields.number,
    difficulty_recorded: t.qoder_fields.difficulty_as_recorded,
    difficulty_operator: op ? op.label : null,
    in_scene: SCENE_TRAILS.some(d => d.trailId === t.trail_id),
    has_line: hasLine,
    has_elevation: hasElev,
    has_difficulty_source: hasDiff,
    missing,
    line_ids: t.line_ids,
    length_m: t.qoder_fields.length_m,
    vertical_m: t.qoder_fields.vertical_m,
    review_codes: t.review_codes,
  };
});

export const resort = {
  resort_id: resortIndex.resort_id,
  name: resortIndex.name,
  source_date: resortIndex.source_date,
  sources: [
    'docs/雪瞰_数据交接/首发数据/wanda-changbaishan/index.json',
    'docs/雪瞰_数据交接/首发数据/wanda-changbaishan/terrain.grid.json',
    'docs/雪瞰_数据交接/首发数据/wanda-changbaishan/lines.geojson',
    'docs/雪瞰_数据交接/首发数据/wanda-changbaishan/profiles.json',
  ],
  terrain,
  trails,
  lifts: resortIndex.lifts,
  profileById,
  lineById,
  inventory,
  sampleTrail,
};