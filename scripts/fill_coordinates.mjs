import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const resorts = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'resorts.json'), 'utf8')).resorts;
const LOG_PATH = path.join(ROOT, 'data', 'raw', 'geocode_log.json');
const PATCH_PATH = path.join(ROOT, 'data', 'raw', 'resorts_coords_patch.json');

const provinceFull = {
  安徽: '安徽省', 福建: '福建省', 广东: '广东省', 广西: '广西壮族自治区', 贵州: '贵州省',
  河南: '河南省', 湖北: '湖北省', 湖南: '湖南省', 江苏: '江苏省', 江西: '江西省',
  山东: '山东省', 浙江: '浙江省', 四川: '四川省', 陕西: '陕西省', 山西: '山西省',
  河北: '河北省', 辽宁: '辽宁省', 吉林: '吉林省', 黑龙江: '黑龙江省', 甘肃: '甘肃省',
  青海: '青海省', 云南: '云南省', 海南: '海南省', 内蒙古: '内蒙古自治区', 宁夏: '宁夏回族自治区',
  西藏: '西藏自治区', 新疆: '新疆维吾尔自治区', 北京: '北京市', 天津: '天津市', 上海: '上海市', 重庆: '重庆市',
};
const normProv = (s) => provinceFull[s] || s || '';
const normCity = (s) => (s || '').replace(/(市|州|盟|地区)$/, '');
const normName = (s) => (s || '').replace(/\s/g, '').replace(/滑雪旅游度假区|滑雪度假区|旅游度假区|滑雪场|度假区|国际|有限公司|有限责任公司|股份|风景区|景区/g, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const inChina = (lat, lng) => lat >= 18 && lat <= 54 && lng >= 73 && lng <= 135;

// ---- coordinate conversions ----
const A = 6378245.0, EE = 0.00669342162296594323;
function outOfChina(lat, lng) { return lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271; }
function tLat(x, y) {
  let r = -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
  r += ((20 * Math.sin(6 * x * Math.PI) + 20 * Math.sin(2 * x * Math.PI)) * 2) / 3;
  r += ((20 * Math.sin(y * Math.PI) + 40 * Math.sin((y / 3) * Math.PI)) * 2) / 3;
  r += ((160 * Math.sin((y / 12) * Math.PI) + 320 * Math.sin((y * Math.PI) / 30)) * 2) / 3;
  return r;
}
function tLng(x, y) {
  let r = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  r += ((20 * Math.sin(6 * x * Math.PI) + 20 * Math.sin(2 * x * Math.PI)) * 2) / 3;
  r += ((20 * Math.sin(x * Math.PI) + 40 * Math.sin((x / 3) * Math.PI)) * 2) / 3;
  r += ((150 * Math.sin((x / 12) * Math.PI) + 300 * Math.sin((x / 30) * Math.PI)) * 2) / 3;
  return r;
}
function gcj02ToWgs84(lat, lng) {
  if (outOfChina(lat, lng)) return [lat, lng];
  let dLat = tLat(lng - 105, lat - 35), dLng = tLng(lng - 105, lat - 35);
  const radLat = (lat / 180) * Math.PI;
  let magic = Math.sin(radLat); magic = 1 - EE * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180) / (((A * (1 - EE)) / (magic * sqrtMagic)) * Math.PI);
  dLng = (dLng * 180) / ((A / sqrtMagic) * Math.cos(radLat) * Math.PI);
  return [lat - dLat, lng - dLng];
}
function bd09ToGcj02(lat, lng) {
  const x = lng - 0.0065, y = lat - 0.006;
  const z = Math.sqrt(x * x + y * y) - 0.00002 * Math.sin(y * Math.PI * 3000 / 180);
  const theta = Math.atan2(y, x) - 0.000003 * Math.cos(x * Math.PI * 3000 / 180);
  return [z * Math.sin(theta), z * Math.cos(theta)];
}
function toWgs84(lat, lng, system) {
  if (system === 'BD09') { const [gLat, gLng] = bd09ToGcj02(lat, lng); return gcj02ToWgs84(gLat, gLng); }
  if (system === 'GCJ02') return gcj02ToWgs84(lat, lng);
  return [lat, lng];
}

// ---- fetch with hard timeout (watchdog, not relying on AbortSignal alone) ----
async function fetchJson(url, timeoutMs = 20000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs - 1000);
  const watchdog = sleep(timeoutMs).then(() => { throw new Error('watchdog'); });
  try {
    const res = await Promise.race([fetch(url, { headers: { 'User-Agent': '3D-ski-terrain-research/1.0 (ski resort coordinate lookup)' }, signal: ctrl.signal }), watchdog]);
    if (res.status === 429 || res.status >= 500) return { retry: true };
    if (!res.ok) return null;
    return await Promise.race([res.json(), sleep(10000).then(() => null)]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    ctrl.abort();
  }
}

async function nominatimQuery(q) {
  const url = 'https://nominatim.openstreetmap.org/search?' + new URLSearchParams({ q, format: 'jsonv2', countrycodes: 'cn', addressdetails: '1', limit: '5' });
  let j = await fetchJson(url);
  if (j?.retry) { await sleep(6000); j = await fetchJson(url); }
  await sleep(1100);
  if (!Array.isArray(j)) return [];
  return j.map((x) => ({
    name: x.name || x.display_name?.split(',')[0] || '', state: x.address?.state || '', city: x.address?.city || x.address?.town || x.address?.county || '',
    lat: parseFloat(x.lat), lng: parseFloat(x.lon), osm_type: x.osm_type, osm_id: x.osm_id, via: 'nominatim',
  }));
}

function scoreCandidate(c, r) {
  if (!inChina(c.lat, c.lng)) return null;
  const stateOk = normProv(c.state) === normProv(r.province);
  const cityOk = c.city && r.city && (normCity(c.city) === normCity(r.city) || normCity(c.city).includes(normCity(r.city)) || normCity(r.city).includes(normCity(c.city)));
  const names = [r.name_official, ...(r.aliases || [])].map(normName).filter(Boolean);
  const cn = normName(c.name);
  let nameScore = 0;
  if (cn) for (const n of names) {
    if (cn === n) { nameScore = 3; break; }
    if (n.length >= 2 && cn.length >= 2 && (cn.includes(n) || n.includes(cn))) nameScore = Math.max(nameScore, 2);
  }
  const accepted = stateOk && (nameScore >= 2 || (cityOk && nameScore >= 1));
  if (!accepted) return null;
  const typeRank = c.osm_type === 'relation' ? 2 : c.osm_type === 'way' ? 1 : 0;
  return { rank: nameScore * 10 + (cityOk ? 4 : 0) + typeRank, nameScore, cityOk, ...c };
}
function bestMatch(cands, r) {
  return cands.map((c) => scoreCandidate(c, r)).filter(Boolean).sort((a, b) => b.rank - a.rank)[0] || null;
}

// ---- per-resort processing ----
async function processResort(r) {
  const loc = r.location || {};
  const entry = { id: r.id, name: r.name_official, province: r.province, status: null, method: null, query: null, chosen: null };

  if (loc.lat != null && loc.system === 'WGS84') {
    entry.status = 'kept_existing_wgs84';
    return { entry, patchRecord: null };
  }

  const queries = [...new Set([
    r.name_official,
    r.city ? `${r.city} ${normName(r.name_official)}` : null,
    (r.aliases || [])[0] ? `${r.city || ''} ${(r.aliases || [])[0]}`.trim() : null,
  ].filter(Boolean))];

  let best = null, usedQuery = null;
  for (const q of queries) {
    best = bestMatch(await nominatimQuery(q), r);
    if (best) { usedQuery = q; break; }
  }

  if (best) {
    entry.status = 'matched'; entry.method = 'nominatim'; entry.query = usedQuery;
    entry.chosen = { name: best.name, state: best.state, city: best.city, lat: best.lat, lng: best.lng, osm: `${best.osm_type}/${best.osm_id}` };
    return { entry, patchRecord: { id: r.id, location: { lat: +best.lat.toFixed(6), lng: +best.lng.toFixed(6), system: 'WGS84', source: `OpenStreetMap (nominatim, ${best.osm_type}/${best.osm_id}, query="${usedQuery}")` } } };
  }
  if (loc.lat != null && (loc.system === 'GCJ02' || loc.system === 'BD09')) {
    const [wLat, wLng] = toWgs84(loc.lat, loc.lng, loc.system);
    entry.status = 'converted'; entry.method = `${loc.system}→WGS84`;
    return { entry, patchRecord: { id: r.id, location: { lat: +wLat.toFixed(6), lng: +wLng.toFixed(6), system: 'WGS84', source: `${loc.system}→WGS84转换 (原出处: ${loc.source || '见原记录'})` } } };
  }
  entry.status = 'missing';
  return { entry, patchRecord: null };
}

// ---- checkpoint / resume ----
let log = [], patch = [];
if (fs.existsSync(LOG_PATH)) {
  try {
    const old = JSON.parse(fs.readFileSync(LOG_PATH, 'utf8'));
    log = old.log || [];
    if (fs.existsSync(PATCH_PATH)) patch = JSON.parse(fs.readFileSync(PATCH_PATH, 'utf8')).resorts || [];
    console.log(`resume: ${log.length} already processed`);
  } catch { console.log('checkpoint unreadable, starting fresh'); }
}
const processedIds = new Set(log.map((e) => e.id));
const patchById = new Map(patch.map((p) => [p.id, p]));

function checkpoint() {
  fs.writeFileSync(PATCH_PATH, JSON.stringify({ resorts: [...patchById.values()] }, null, 2));
  const stats = { matched: 0, converted: 0, kept_existing_wgs84: 0, missing: 0, timeout: 0 };
  for (const e of log) stats[e.status] = (stats[e.status] || 0) + 1;
  fs.writeFileSync(LOG_PATH, JSON.stringify({ stats, missing: log.filter((e) => e.status === 'missing' || e.status === 'timeout').map((e) => ({ id: e.id, name: e.name, province: e.province })), log }, null, 2));
  return stats;
}

// ---- main ----
let done = 0;
for (const r of resorts) {
  if (processedIds.has(r.id)) { done++; continue; }
  let result;
  try {
    result = await Promise.race([
      processResort(r),
      sleep(150000).then(() => ({ entry: { id: r.id, name: r.name_official, province: r.province, status: 'timeout' }, patchRecord: null })),
    ]);
  } catch {
    result = { entry: { id: r.id, name: r.name_official, province: r.province, status: 'timeout' }, patchRecord: null };
  }
  log.push(result.entry);
  if (result.patchRecord) patchById.set(r.id, result.patchRecord);
  done++;
  if (done % 10 === 0) {
    const s = checkpoint();
    console.log(`progress ${done}/${resorts.length} | matched:${s.matched} converted:${s.converted} kept:${s.kept_existing_wgs84} missing:${s.missing} timeout:${s.timeout}`);
  }
}
const s = checkpoint();
console.log(`DONE ${resorts.length} | matched:${s.matched} converted:${s.converted} kept:${s.kept_existing_wgs84} missing:${s.missing} timeout:${s.timeout}`);
console.log('missing:', JSON.stringify(log.filter((e) => e.status === 'missing' || e.status === 'timeout').map((e) => e.id)));