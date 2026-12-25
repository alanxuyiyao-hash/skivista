#!/usr/bin/env node
/**
 * 一键生成 DIY 雪场数据包骨架（data/<resort-id>/）。
 *
 * 如果 <resort-id> 已存在于全国 457 家雪场资料库（data/resorts.json）中，
 * 会自动带入该雪场的名称、经纬度坐标与已收录雪道/索道清单，并生成可直接预览的示例地形网格与雪道剖面。
 *
 * 用法：
 *   npm run new:resort -- beidahu
 *   npm run new:resort -- my-local-hill
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const resortId = process.argv[2]?.trim();

if (!resortId || !/^[a-z0-9][a-z0-9_-]*$/i.test(resortId)) {
  console.error('用法：npm run new:resort -- <resort-id>（仅支持字母、数字、连字符，如 beidahu / wanlong）');
  process.exit(1);
}

const outDir = resolve(root, 'data', resortId);
if (existsSync(outDir)) {
  console.error(`目录已存在：data/${resortId}/。为避免覆盖你的数据，已取消创建。`);
  process.exit(1);
}

// 尝试从全国 457 家主表中预填充基础信息
let masterResort = null;
let masterTrails = [];
let masterLifts = [];
try {
  const rawResorts = JSON.parse(readFileSync(resolve(root, 'data/resorts.json'), 'utf8'));
  const list = Array.isArray(rawResorts) ? rawResorts : rawResorts.resorts || [];
  masterResort = list.find(r => r.id === resortId) || null;
} catch {}
try {
  const tl = JSON.parse(readFileSync(resolve(root, 'data/trails_lifts.json'), 'utf8'));
  masterTrails = (tl.trails || []).filter(t => t.resort_id === resortId);
  masterLifts = (tl.lifts || []).filter(l => l.resort_id === resortId);
} catch {}

const name = masterResort?.name_official || resortId;
const province = (masterResort?.province || '中国').replace(/[省市区]$/, '');
const city = (masterResort?.city || masterResort?.district || '').replace(/[市县区]$/, '');
const region = city ? `${province} · ${city}` : province;
const originLon = masterResort?.location?.lng ?? 126.6;
const originLat = masterResort?.location?.lat ?? 43.4;
const summitElev = masterResort?.scale?.summit_m || 1300;
const dropM = Math.min(400, Math.max(120, masterResort?.scale?.vertical_m || 180));
const refElev = summitElev - dropM;

// 生成 41×41 示例坡面网格（方便 DIY 用户先跑通 3D 页面，再替换为真实 Copernicus DEM）
const cols = 41, rows = 41;
const stepDeg = 0.0005;
const deg = Math.PI / 180;
const R = 6371008.8;
const mx = R * deg * Math.cos(originLat * deg);
const mz = R * deg;
const pixelCenterLon = originLon - ((cols - 1) / 2) * stepDeg;
const pixelCenterLat = originLat + ((rows - 1) / 2) * stepDeg;

const elevationRows = [];
for (let r = 0; r < rows; r++) {
  const row = [];
  const v = r / (rows - 1); // 0 = 北(山顶), 1 = 南(山脚)
  for (let c = 0; c < cols; c++) {
    const u = c / (cols - 1) - 0.5;
    const ridge = Math.cos(u * Math.PI * 1.4) * 28;
    const elev = refElev + (1 - v) * dropM + ridge * (1 - v * 0.5);
    row.push(Math.round(elev * 10) / 10);
  }
  elevationRows.push(row);
}

const grid = {
  resort_id: resortId,
  source: 'DIY 模板示例地形（请按 docs/DIY_ADD_RESORT.md 替换为真实 DEM）',
  crs: 'EPSG:4326',
  nominal_resolution_m: 30,
  vertical_exaggeration: 1.0,
  earth_radius_m: R,
  origin_lon: originLon,
  origin_lat: originLat,
  pixel_center_lon: pixelCenterLon,
  pixel_center_lat: pixelCenterLat,
  longitude_step: stepDeg,
  latitude_step: -stepDeg,
  columns: cols,
  rows,
  reference_elevation_m: refElev,
  world_axes: 'x=east, y=elevation-ref, z=south',
  elevation_rows_m: elevationRows,
};

function makeSampleTrail(lineId, offsetU, slopeBoost) {
  const pts = [];
  const dist = [];
  const elevs = [];
  const coords = [];
  let acc = 0;
  const steps = 25;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const lat = originLat + (0.35 - t * 0.7) * ((rows - 1) * stepDeg);
    const lon = originLon + (offsetU + Math.sin(t * Math.PI * 2) * 0.04) * ((cols - 1) * stepDeg);
    const x = Math.round((lon - originLon) * mx * 100) / 100;
    const z = Math.round((originLat - lat) * mz * 100) / 100;
    const elev = Math.round((refElev + (1 - t) * dropM * slopeBoost) * 10) / 10;
    const y = Math.round((elev - refElev) * 100) / 100;
    if (i > 0) {
      const prev = pts[i - 1];
      acc += Math.hypot(x - prev[0], z - prev[2]);
    }
    pts.push([x, y, z]);
    dist.push(Math.round(acc * 100) / 100);
    elevs.push(elev);
    coords.push([Number(lon.toFixed(6)), Number(lat.toFixed(6))]);
  }
  return {
    profile: {
      id: lineId,
      origin_lon: originLon,
      origin_lat: originLat,
      reference_elevation_m: refElev,
      horizontal_length_m: dist[dist.length - 1],
      start_elevation_m: elevs[0],
      end_elevation_m: elevs[elevs.length - 1],
      distance_m: dist,
      elevation_m: elevs,
      world_xyz_m: pts,
    },
    geojson: {
      type: 'Feature',
      properties: { id: lineId, kind: 'piste' },
      geometry: { type: 'LineString', coordinates: coords },
    },
  };
}

const sampleA = makeSampleTrail(`diy-${resortId}-trail-1`, -0.14, 0.85);
const sampleB = makeSampleTrail(`diy-${resortId}-trail-2`, 0.14, 1.05);

const t1Name = masterTrails[0]?.name || '示例初级道';
const t2Name = masterTrails[1]?.name || '示例高级道';
const t1Id = masterTrails[0]?.id || `${resortId}--trail-1`;
const t2Id = masterTrails[1]?.id || `${resortId}--trail-2`;

const today = new Date().toISOString().slice(0, 10);
const indexJson = {
  resort_id: resortId,
  name,
  source_date: today,
  linework: 'lines.geojson',
  elevation_grid: 'terrain.grid.json',
  profiles: 'profiles.json',
  trails: [
    {
      trail_id: t1Id,
      name: t1Name,
      qoder_fields: {
        number: 'A1',
        difficulty_as_recorded: masterTrails[0]?.difficulty_official || 'beginner',
        length_m: Math.round(sampleA.profile.horizontal_length_m),
        vertical_m: Math.round(sampleA.profile.start_elevation_m - sampleA.profile.end_elevation_m),
        source_urls: [],
        lift_ids: [],
      },
      operator_evidence: {
        resort_id: resortId,
        name: t1Name,
        number: 'A1',
        label: '★初级道',
        website_code: 'A1',
        categories: ['beginner'],
      },
      line_ids: [sampleA.profile.id],
      review_codes: ['diy_template'],
    },
    {
      trail_id: t2Id,
      name: t2Name,
      qoder_fields: {
        number: 'B1',
        difficulty_as_recorded: masterTrails[1]?.difficulty_official || 'advanced',
        length_m: Math.round(sampleB.profile.horizontal_length_m),
        vertical_m: Math.round(sampleB.profile.start_elevation_m - sampleB.profile.end_elevation_m),
        source_urls: [],
        lift_ids: [],
      },
      operator_evidence: {
        resort_id: resortId,
        name: t2Name,
        number: 'B1',
        label: '★★★高级道',
        website_code: 'B1',
        categories: ['advanced'],
      },
      line_ids: [sampleB.profile.id],
      review_codes: ['diy_template'],
    },
  ],
  lifts: masterLifts.slice(0, 4).map(l => ({
    lift_id: l.id,
    name: l.name,
    type: l.type || 'chair_lift',
  })),
};

mkdirSync(outDir, { recursive: true });
writeFileSync(resolve(outDir, 'index.json'), JSON.stringify(indexJson, null, 2) + '\n');
writeFileSync(resolve(outDir, 'terrain.grid.json'), JSON.stringify(grid) + '\n');
writeFileSync(resolve(outDir, 'profiles.json'), JSON.stringify({
  origin_lon: originLon,
  origin_lat: originLat,
  reference_elevation_m: refElev,
  features: [sampleA.profile, sampleB.profile],
}, null, 2) + '\n');
writeFileSync(resolve(outDir, 'lines.geojson'), JSON.stringify({
  type: 'FeatureCollection',
  features: [sampleA.geojson, sampleB.geojson],
}, null, 2) + '\n');

console.log(`✅ 已生成雪场数据骨架：data/${resortId}/`);
if (masterResort) {
  console.log(`   已从全国资料库匹配：${name} (${region}, ${originLat.toFixed(4)}°N, ${originLon.toFixed(4)}°E)`);
}
console.log(`\n下一步：把下面这段配置加到 src/config/resorts.js 的 RESORT_REGISTRY 中：\n`);
console.log(`  '${resortId}': {
    id: '${resortId}',
    name: '${name}',
    fullName: '${name}',
    shortName: '${name.replace(/国际|滑雪度假区|滑雪场|度假区/g, '') || name}',
    roman: '${resortId}',
    region: '${region}',
    regionSlash: '${province} / ${name}',
    tagline: 'DIY 接入的 3D 雪场',
    dataDir: '${resortId}',
    hasFull3D: true,
    defaultTrail: 'e1',
    sceneTrails: [
      { key: 'f2', trailId: '${t1Id}', lineId: '${sampleA.profile.id}', liftId: null, color: 0x2e9e6b, css: 'f2' },
      { key: 'e1', trailId: '${t2Id}', lineId: '${sampleB.profile.id}', liftId: null, color: 0xd5493f, css: 'e1' },
    ],
    lifts: [],
    assets: {},
  },`);
console.log(`\n然后运行：npm run check:resort -- ${resortId}`);
console.log(`预览地址：http://localhost:5173/resort.html?resort=${resortId}&style=real&relief=1`);
