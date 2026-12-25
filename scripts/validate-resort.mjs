#!/usr/bin/env node
/**
 * 校验雪场 3D 数据包（data/<resort-id>/）及注册表（src/config/resorts.js）。
 *
 * 用法：
 *   npm run check:resort                      # 校验所有已注册的 3D 雪场
 *   npm run check:resort -- wanda-changbaishan
 *   npm run check:resort -- beidahu           # 校验尚未注册的 DIY 数据包
 */

import { existsSync, readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { RESORT_REGISTRY } from '../src/config/resorts.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2).filter(a => !a.startsWith('-'));
const targets = args.length > 0 ? args : Object.keys(RESORT_REGISTRY);

let totalErrors = 0;
let totalWarnings = 0;

function validateResort(id) {
  const cfg = RESORT_REGISTRY[id];
  const dataDir = cfg?.dataDir || id;
  const dir = resolve(root, 'data', dataDir);
  const errors = [];
  const warnings = [];

  console.log(`\n🏔️  校验雪场：${id} (data/${dataDir}/)`);

  if (!cfg) {
    warnings.push(`尚未在 src/config/resorts.js 的 RESORT_REGISTRY 中注册（注册后即可在首页雪岛点击进入）`);
  }

  const required = ['index.json', 'terrain.grid.json', 'profiles.json', 'lines.geojson'];
  for (const f of required) {
    if (!existsSync(resolve(dir, f))) {
      errors.push(`缺少必需文件：data/${dataDir}/${f}`);
    }
  }
  if (errors.length > 0) {
    return report(errors, warnings);
  }

  const readJson = (name) => {
    try {
      return JSON.parse(readFileSync(resolve(dir, name), 'utf8'));
    } catch (e) {
      errors.push(`${name} JSON 解析失败：${e.message}`);
      return null;
    }
  };

  const idx = readJson('index.json');
  const grid = readJson('terrain.grid.json');
  const profiles = readJson('profiles.json');
  const lines = readJson('lines.geojson');
  if (!idx || !grid || !profiles || !lines) {
    return report(errors, warnings);
  }

  // 1. 地形网格校验
  const rows = grid.rows;
  const cols = grid.columns;
  if (!Number.isInteger(rows) || rows < 2 || !Number.isInteger(cols) || cols < 2) {
    errors.push(`terrain.grid.json 的 rows(${rows}) / columns(${cols}) 必须是 >= 2 的整数`);
  }
  if (!Array.isArray(grid.elevation_rows_m) || grid.elevation_rows_m.length !== rows) {
    errors.push(`terrain.grid.json 的 elevation_rows_m 行数与 rows(${rows}) 不一致`);
  } else {
    let badCells = 0;
    for (let r = 0; r < rows; r++) {
      const row = grid.elevation_rows_m[r];
      if (!Array.isArray(row) || row.length !== cols) {
        errors.push(`terrain.grid.json 第 ${r} 行列数与 columns(${cols}) 不一致`);
        break;
      }
      for (let c = 0; c < cols; c++) {
        if (!Number.isFinite(row[c])) badCells++;
      }
    }
    if (badCells > 0) errors.push(`terrain.grid.json 存在 ${badCells} 个非数值高程点`);
  }
  for (const k of ['origin_lon', 'origin_lat', 'pixel_center_lon', 'pixel_center_lat', 'longitude_step', 'latitude_step', 'reference_elevation_m']) {
    if (!Number.isFinite(grid[k])) errors.push(`terrain.grid.json 缺少有效数值字段 ${k}`);
  }

  // 2. 高程剖面与 GeoJSON 线位校验
  const profileMap = new Map();
  if (!Array.isArray(profiles.features) || profiles.features.length === 0) {
    errors.push('profiles.json 至少需要包含 1 条有效高程剖面 feature');
  } else {
    for (const f of profiles.features) {
      if (!f?.id) { errors.push('profiles.json 存在缺少 id 的 feature'); continue; }
      const n = f.distance_m?.length || 0;
      if (n < 2 || f.elevation_m?.length !== n || f.world_xyz_m?.length !== n) {
        errors.push(`profiles.json 中 ${f.id} 的 distance_m / elevation_m / world_xyz_m 长度不一致或少于 2 点`);
        continue;
      }
      profileMap.set(f.id, f);
    }
  }

  const lineMap = new Map();
  if (lines.type !== 'FeatureCollection' || !Array.isArray(lines.features)) {
    errors.push('lines.geojson 必须是标准 GeoJSON FeatureCollection');
  } else {
    for (const f of lines.features) {
      const fid = f?.properties?.id;
      if (fid) lineMap.set(fid, f);
    }
  }

  // 3. index.json 雪道与场景绑定校验
  const trails = Array.isArray(idx.trails) ? idx.trails : [];
  if (trails.length === 0) {
    errors.push('index.json 的 trails 为空');
  }
  const boundTrails = trails.filter(t => (t.line_ids || []).some(lid => profileMap.has(lid)));
  if (boundTrails.length === 0) {
    errors.push('index.json 中没有任何雪道能绑定到 profiles.json 的线位 ID');
  } else if (boundTrails.length < 2) {
    warnings.push(`当前只有 ${boundTrails.length} 条雪道带高程剖面（建议至少 2 条以开启「同段比坡」功能）`);
  }

  if (cfg?.sceneTrails?.length) {
    for (const st of cfg.sceneTrails) {
      if (!trails.some(t => t.trail_id === st.trailId)) {
        errors.push(`resorts.js 中 sceneTrails 引用的 trailId "${st.trailId}" 在 index.json 中不存在`);
      }
      if (!profileMap.has(st.lineId)) {
        errors.push(`resorts.js 中 sceneTrails 引用的 lineId "${st.lineId}" 在 profiles.json 中不存在`);
      }
      if (!lineMap.has(st.lineId)) {
        warnings.push(`resorts.js 中 sceneTrails 引用的 lineId "${st.lineId}" 在 lines.geojson 中未找到`);
      }
    }
  }

  if (cfg?.lifts?.length) {
    for (const lf of cfg.lifts) {
      if (!profileMap.has(lf.lineId)) {
        warnings.push(`resorts.js 中索道 "${lf.short}" 的 lineId "${lf.lineId}" 在 profiles.json 中未找到，将被自动跳过`);
      }
    }
  }

  console.log(`   网格：${cols}×${rows} | 剖面：${profileMap.size} 条 | 线位：${lineMap.size} 条 | 可滑行雪道：${boundTrails.length}/${trails.length} 条`);
  return report(errors, warnings);
}

function report(errors, warnings) {
  totalErrors += errors.length;
  totalWarnings += warnings.length;
  for (const w of warnings) console.log(`   ⚠️  ${w}`);
  for (const e of errors) console.log(`   ❌ ${e}`);
  if (errors.length === 0) console.log('   ✅ 校验通过');
}

for (const id of targets) {
  validateResort(id);
}

console.log(`\n完成：共检查 ${targets.length} 个雪场，${totalErrors} 个错误，${totalWarnings} 条提示。`);
if (totalErrors > 0) process.exit(1);
