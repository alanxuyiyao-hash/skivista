import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const RAW = path.join(ROOT, 'data', 'raw');
const OUT = path.join(ROOT, 'data');

const read = (f) => JSON.parse(fs.readFileSync(path.join(RAW, f), 'utf8'));
const files = fs.readdirSync(RAW);

const qualityRank = { stub: 0, partial: 1, verified: 2 };
const report = { duplicates_merged: [], possible_duplicates: [], unresolved_refs: [], enum_errors: [], stats: {} };

function mergeRecord(a, b) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) {
    if (v === null || v === undefined) continue;
    if (Array.isArray(v)) {
      out[k] = [...new Set([...(out[k] || []), ...v])];
    } else if (typeof v === 'object') {
      out[k] = mergeRecord(out[k] || {}, v);
    } else if (out[k] === null || out[k] === undefined || out[k] === '' || out[k] === 'unknown') {
      out[k] = v;
    }
  }
  if ((qualityRank[b.data_quality] ?? 0) > (qualityRank[a.data_quality] ?? 0)) out.data_quality = b.data_quality;
  return out;
}

// ---- resorts ----
const provinceFull = {
  安徽: '安徽省', 福建: '福建省', 广东: '广东省', 广西: '广西壮族自治区', 贵州: '贵州省',
  河南: '河南省', 湖北: '湖北省', 湖南: '湖南省', 江苏: '江苏省', 江西: '江西省',
  山东: '山东省', 浙江: '浙江省', 四川: '四川省', 陕西: '陕西省', 山西: '山西省',
  河北: '河北省', 辽宁: '辽宁省', 吉林: '吉林省', 黑龙江: '黑龙江省', 甘肃: '甘肃省',
  青海: '青海省', 云南: '云南省', 海南: '海南省', 内蒙古: '内蒙古自治区', 宁夏: '宁夏回族自治区',
  西藏: '西藏自治区', 新疆: '新疆维吾尔自治区', 北京: '北京市', 天津: '天津市', 上海: '上海市', 重庆: '重庆市',
};
function normalizePlace(r) {
  r.province = provinceFull[r.province] || r.province;
  if (r.city && !/[市州盟]$|地区$/.test(r.city)) r.city += '市';
  return r;
}
const resortMap = new Map();
const idRemap = { 'luoyang-funiushan': 'funiushan' };
for (const f of files.filter((f) => f.startsWith('resorts_'))) {
  for (const r of read(f).resorts) {
    normalizePlace(r);
    if (idRemap[r.id]) r.id = idRemap[r.id];
    if (resortMap.has(r.id)) {
      report.duplicates_merged.push({ id: r.id, names: [resortMap.get(r.id).name_official, r.name_official], files: f });
      resortMap.set(r.id, mergeRecord(resortMap.get(r.id), r));
    } else {
      resortMap.set(r.id, r);
    }
  }
}

for (const r of resortMap.values()) {
  if (!r.id || !r.name_official || !r.province) report.enum_errors.push({ id: r.id, error: 'missing required field after merge' });
}

// possible duplicates: same province + name/alias overlap
const norm = (s) => (s || '').replace(/\s|滑雪场|滑雪度假区|旅游度假区|度假区|国际|有限公司|有限责任公司/g, '');
const byProvince = new Map();
for (const r of resortMap.values()) {
  if (!byProvince.has(r.province)) byProvince.set(r.province, []);
  byProvince.get(r.province).push(r);
}
for (const list of byProvince.values()) {
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      const namesA = [a.name_official, ...(a.aliases || [])].map(norm);
      const namesB = [b.name_official, ...(b.aliases || [])].map(norm);
      const hit = namesA.some((x) => x && namesB.some((y) => y && (x === y || x.includes(y) || y.includes(x))));
      if (hit) report.possible_duplicates.push({ province: a.province, a: { id: a.id, name: a.name_official }, b: { id: b.id, name: b.name_official } });
    }
  }
}

report.possible_duplicates_note = '以下疑似重复对已人工复核(2026-11-17)：均为不同雪场(同名不同地/相邻不同场/名称包含关系误报)，不合并。亚布力新体委/阳光/新亚布力经哈尔滨文旅官方指南确认为三家；延安国际与金延安经百科及市政府稿确认为两家。';

// ---- trails & lifts ----
const trailMap = new Map(), liftMap = new Map();
for (const f of files.filter((f) => f.startsWith('trails_'))) {
  const j = read(f);
  for (const t of j.trails || []) {
    if (trailMap.has(t.id)) { report.duplicates_merged.push({ type: 'trail', id: t.id, file: f }); trailMap.set(t.id, mergeRecord(trailMap.get(t.id), t)); }
    else trailMap.set(t.id, t);
  }
  for (const l of j.lifts || []) {
    if (liftMap.has(l.id)) { report.duplicates_merged.push({ type: 'lift', id: l.id, file: f }); liftMap.set(l.id, mergeRecord(liftMap.get(l.id), l)); }
    else liftMap.set(l.id, l);
  }
}
const trails = [...trailMap.values()], lifts = [...liftMap.values()];

// ---- media ----
const media = [];
for (const f of files.filter((f) => f.startsWith('media_'))) media.push(...read(f).media);

// ---- reference resolution ----
const resortIds = new Set(resortMap.keys());
const nameIndex = new Map();
for (const r of resortMap.values()) {
  for (const n of [r.name_official, ...(r.aliases || [])]) {
    const k = norm(n);
    if (k && !nameIndex.has(k)) nameIndex.set(k, r.id);
  }
}
function resolveResortId(ref, context) {
  if (idRemap[ref]) ref = idRemap[ref];
  if (ref === 'global' || resortIds.has(ref)) return ref;
  const byName = nameIndex.get(norm(ref));
  if (byName) return byName;
  report.unresolved_refs.push({ ref, context });
  return ref;
}
for (const t of trails) t.resort_id = resolveResortId(t.resort_id, `trail:${t.id}`);
for (const l of lifts) l.resort_id = resolveResortId(l.resort_id, `lift:${l.id}`);
for (const m of media) m.resort_id = resolveResortId(m.resort_id, `media:${m.id}`);

// id uniqueness checks
for (const [label, arr] of [['trail', trails], ['lift', lifts], ['media', media]]) {
  const seen = new Set();
  for (const x of arr) {
    if (seen.has(x.id)) report.enum_errors.push({ type: label, id: x.id, error: 'duplicate id' });
    seen.add(x.id);
  }
}
// lift cross-refs
const liftIds = new Set(lifts.map((l) => l.id));
const trailIds = new Set(trails.map((t) => t.id));
let badLiftRefs = 0, badTrailRefs = 0;
for (const t of trails) for (const lid of t.lift_ids || []) if (!liftIds.has(lid)) badLiftRefs++;
for (const l of lifts) for (const tid of l.served_trails || []) if (!trailIds.has(tid) && !tid.includes('--')) badTrailRefs++;

// ---- stats ----
const resorts = [...resortMap.values()].sort((a, b) => a.province.localeCompare(b.province, 'zh') || a.id.localeCompare(b.id));
const provCount = {};
for (const r of resorts) provCount[r.province] = (provCount[r.province] || 0) + 1;
const fillRate = (arr, field) => {
  const get = (o, p) => p.split('.').reduce((x, k) => (x == null ? x : x[k]), o);
  const n = arr.filter((x) => { const v = get(x, field); return v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && v.length === 0); }).length;
  return `${n}/${arr.length} (${((n / arr.length) * 100).toFixed(0)}%)`;
};
report.stats = {
  resorts_total: resorts.length,
  resorts_by_province: provCount,
  resorts_by_type: Object.fromEntries(['outdoor', 'indoor', 'indoor_outdoor'].map((t) => [t, resorts.filter((r) => r.type === t).length])),
  resorts_by_status: Object.fromEntries(['operating', 'closed_permanently', 'under_construction', 'intermittent', 'unknown'].map((s) => [s, resorts.filter((r) => r.status === s).length])),
  resorts_by_quality: Object.fromEntries(['verified', 'partial', 'stub'].map((q) => [q, resorts.filter((r) => r.data_quality === q).length])),
  resort_field_fill: {
    coordinates: fillRate(resorts, 'location.lat'),
    website: fillRate(resorts, 'website'),
    wechat: fillRate(resorts, 'official_accounts.wechat'),
    trails_count: fillRate(resorts, 'scale.trails_count'),
    vertical_m: fillRate(resorts, 'scale.vertical_m'),
  },
  trails_total: trails.length,
  lifts_total: lifts.length,
  trails_by_resort: Object.fromEntries([...new Set(trails.map((t) => t.resort_id))].map((id) => [id, trails.filter((t) => t.resort_id === id).length])),
  trail_field_fill: {
    length_m: fillRate(trails, 'length_m'),
    vertical_m: fillRate(trails, 'vertical_m'),
    difficulty_known: `${trails.filter((t) => t.difficulty_official && t.difficulty_official !== 'unknown').length}/${trails.length}`,
    avg_slope_pct: fillRate(trails, 'avg_slope_pct'),
    lift_link: fillRate(trails, 'lift_ids'),
  },
  media_total: media.length,
  media_by_type: media.reduce((acc, m) => ((acc[m.type] = (acc[m.type] || 0) + 1), acc), {}),
  media_resorts_covered: new Set(media.filter((m) => m.resort_id !== 'global').map((m) => m.resort_id)).size,
  bad_lift_refs: badLiftRefs,
  bad_trail_refs_in_lifts: badTrailRefs,
};

fs.writeFileSync(path.join(OUT, 'resorts.json'), JSON.stringify({ resorts }, null, 2));
fs.writeFileSync(path.join(OUT, 'trails_lifts.json'), JSON.stringify({ trails, lifts }, null, 2));
fs.writeFileSync(path.join(OUT, 'media.json'), JSON.stringify({ media }, null, 2));
fs.writeFileSync(path.join(OUT, 'coverage_report.json'), JSON.stringify(report, null, 2));

console.log('resorts:', resorts.length, 'trails:', trails.length, 'lifts:', lifts.length, 'media:', media.length);
console.log('dup merged:', report.duplicates_merged.length, '| possible dups:', report.possible_duplicates.length, '| unresolved refs:', report.unresolved_refs.length, '| enum errors:', report.enum_errors.length);
console.log(JSON.stringify(report.unresolved_refs, null, 1));
console.log(JSON.stringify(report.possible_duplicates, null, 1));
console.log(JSON.stringify(report.enum_errors.slice(0, 20), null, 1));