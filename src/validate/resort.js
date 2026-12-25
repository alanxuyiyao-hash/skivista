import { getActiveResortId, getResortConfig, DEFAULT_RESORT_ID } from '../config/resorts.js';

const indexModules = import.meta.glob('../../data/*/index.json');
const gridModules = import.meta.glob('../../data/*/terrain.grid.json');
const profileModules = import.meta.glob('../../data/*/profiles.json');
const linesModules = import.meta.glob('../../data/*/lines.geojson', { query: '?raw', import: 'default' });

const activeId = getActiveResortId();
const resortConfig = getResortConfig(activeId);

async function loadResortBundle(dataDir) {
  const base = `../../data/${dataDir}`;
  const loadIndex = indexModules[`${base}/index.json`];
  const loadGrid = gridModules[`${base}/terrain.grid.json`];
  const loadProfiles = profileModules[`${base}/profiles.json`];
  const loadLines = linesModules[`${base}/lines.geojson`];
  if (!loadIndex || !loadGrid || !loadProfiles || !loadLines) {
    if (dataDir !== DEFAULT_RESORT_ID) {
      console.warn(`[skivista] 未找到雪场数据包 data/${dataDir}/，回退到默认雪场 ${DEFAULT_RESORT_ID}`);
      return loadResortBundle(DEFAULT_RESORT_ID);
    }
    throw new Error(`Missing resort data bundle under data/${dataDir}/`);
  }
  const [idxMod, gridMod, profMod, linesRaw] = await Promise.all([
    loadIndex(),
    loadGrid(),
    loadProfiles(),
    loadLines(),
  ]);
  return {
    dataDir,
    resortIndex: idxMod.default || idxMod,
    grid: gridMod.default || gridMod,
    profiles: profMod.default || profMod,
    lines: JSON.parse(typeof linesRaw === 'string' ? linesRaw : linesRaw.default),
  };
}

const { dataDir, resortIndex, grid, profiles, lines } = await loadResortBundle(resortConfig.dataDir || activeId);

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
const liftById = new Map((resortIndex.lifts || []).map(l => [l.lift_id, l]));

const FALLBACK_COLORS = [0x2e9e6b, 0xd5493f, 0x3b82c4, 0xd98a2b];
const FALLBACK_KEYS = ['f2', 'e1'];

function resolveSceneTrails() {
  const configured = (resortConfig.sceneTrails || []).filter(def =>
    resortIndex.trails.some(t => t.trail_id === def.trailId) && profileById.has(def.lineId)
  );
  if (configured.length > 0) return configured;

  // DIY 自动兜底：若注册表未手写 sceneTrails，则自动挑出前 2 条有高程剖面的雪道
  const auto = [];
  for (const t of resortIndex.trails || []) {
    const lineId = (t.line_ids || []).find(id => profileById.has(id));
    if (!lineId) continue;
    const idx = auto.length;
    auto.push({
      key: FALLBACK_KEYS[idx] || `t${idx + 1}`,
      trailId: t.trail_id,
      lineId,
      liftId: t.qoder_fields?.lift_ids?.[0] || null,
      color: FALLBACK_COLORS[idx % FALLBACK_COLORS.length],
      css: FALLBACK_KEYS[idx] || (idx === 0 ? 'f2' : 'e1'),
    });
    if (auto.length >= 2) break;
  }
  return auto;
}

export const SCENE_TRAILS = resolveSceneTrails();

const SLOPE_NOTE = '坡度为基于高程剖面（Copernicus GLO-30 DSM 采样）的估算，非实测雪面坡度';
const UNVERIFIED = {
  trail_width_m: '待核',
  lift_connection: '待核',
  trail_switch: '待核',
  full_trail_extent: '待核',
};

const DIFF_LABELS = {
  beginner: '初级道',
  intermediate: '中级道',
  advanced: '高级道',
  expert: '专家道',
  novice: '入门道',
};

const trails = SCENE_TRAILS.map((def, idx) => {
  const meta = resortIndex.trails.find(t => t.trail_id === def.trailId);
  const prof = profileById.get(def.lineId);
  const line = lineById.get(def.lineId);
  const pts = prof.world_xyz_m;
  const dist = prof.distance_m;
  const L = dist[dist.length - 1];
  const lift = def.liftId ? liftById.get(def.liftId) : null;
  const op = meta.operator_evidence || {};
  const qf = meta.qoder_fields || {};
  const fallbackLabel = DIFF_LABELS[qf.difficulty_as_recorded] || '雪道';
  const code = op.website_code || qf.number || def.key.toUpperCase();
  const label = op.label || fallbackLabel;
  const drop = prof.start_elevation_m - prof.end_elevation_m;
  return {
    ...def, meta, prof, line, pts, dist, L, lift,
    code,
    label,
    name: meta.name || `雪道 ${idx + 1}`,
    startElev: prof.start_elevation_m,
    endElev: prof.end_elevation_m,
    delivery: {
      trail_id: meta.trail_id,
      number: code,
      name: meta.name,
      difficulty: {
        official_label: op.label || null,
        categories: op.categories || (qf.difficulty_as_recorded ? [qf.difficulty_as_recorded] : []),
        recorded_in_master: qf.difficulty_as_recorded || null,
        source_url: op.url || null,
        retrieved: op.retrieved || null,
        binding_method: op.binding_method || null,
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
        length_m: qf.length_m ?? null,
        vertical_m: qf.vertical_m ?? null,
      },
      unverified: { ...UNVERIFIED },
      lift_ids: qf.lift_ids || [],
      review_codes: meta.review_codes || [],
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
const inventory = (resortIndex.trails || []).map(t => {
  const op = t.operator_evidence;
  const qf = t.qoder_fields || {};
  const hasLine = (t.line_ids || []).length > 0;
  const hasElev = (t.line_ids || []).some(id => profileById.has(id));
  const hasDiff = !!op;
  const missing = [];
  if (!hasLine) missing.push('缺线位');
  if (!hasElev) missing.push('缺高程');
  if (!hasDiff) missing.push('缺难度出处');
  return {
    trail_id: t.trail_id,
    name: t.name,
    number_operator: op ? op.website_code : null,
    number_qoder: qf.number ?? null,
    difficulty_recorded: qf.difficulty_as_recorded ?? null,
    difficulty_operator: op ? op.label : null,
    in_scene: SCENE_TRAILS.some(d => d.trailId === t.trail_id),
    has_line: hasLine,
    has_elevation: hasElev,
    has_difficulty_source: hasDiff,
    missing,
    line_ids: t.line_ids || [],
    length_m: qf.length_m ?? null,
    vertical_m: qf.vertical_m ?? null,
    review_codes: t.review_codes || [],
  };
});

export const resort = {
  resort_id: resortIndex.resort_id || resortConfig.id,
  name: resortIndex.name || resortConfig.name,
  config: resortConfig,
  source_date: resortIndex.source_date,
  sources: [
    `data/${dataDir}/index.json`,
    `data/${dataDir}/terrain.grid.json`,
    `data/${dataDir}/lines.geojson`,
    `data/${dataDir}/profiles.json`,
  ],
  terrain,
  trails,
  lifts: resortIndex.lifts || [],
  profileById,
  lineById,
  inventory,
  sampleTrail,
};