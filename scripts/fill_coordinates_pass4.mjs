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
const normName = (s) => (s || '').replace(/\s/g, '').replace(/滑雪旅游度假区|滑雪度假区|旅游度假区|滑雪场|滑雪|度假区|度假村|国际|有限公司|有限责任公司|股份|风景区|景区/g, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const inChina = (lat, lng) => lat >= 18 && lat <= 54 && lng >= 73 && lng <= 135;

async function fetchJson(url, timeoutMs = 20000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs - 1000);
  const watchdog = sleep(timeoutMs).then(() => { throw new Error('watchdog'); });
  try {
    const res = await Promise.race([fetch(url, { headers: { 'User-Agent': '3D-ski-terrain-research/1.0 (ski resort coordinate lookup)' }, signal: ctrl.signal }), watchdog]);
    if (res.status === 429 || res.status >= 500) return { retry: true };
    if (!res.ok) return null;
    return await Promise.race([res.json(), sleep(10000).then(() => null)]);
  } catch { return null; } finally { clearTimeout(timer); ctrl.abort(); }
}

async function nominatimQuery(q) {
  const url = 'https://nominatim.openstreetmap.org/search?' + new URLSearchParams({ q, format: 'jsonv2', countrycodes: 'cn', addressdetails: '1', limit: '5' });
  let j = await fetchJson(url);
  if (j?.retry) { await sleep(6000); j = await fetchJson(url); }
  await sleep(1100);
  if (!Array.isArray(j)) return [];
  return j.map((x) => ({
    name: x.name || x.display_name?.split(',')[0] || '', state: x.address?.state || '', city: x.address?.city || x.address?.town || x.address?.county || '',
    lat: parseFloat(x.lat), lng: parseFloat(x.lon), osm_type: x.osm_type, osm_id: x.osm_id,
  }));
}

function nameScoreOf(candName, r) {
  const names = [r.name_official, ...(r.aliases || [])].map(normName).filter((n) => n && n.length >= 2);
  const cn = normName(candName);
  if (!cn || cn.length < 2) return 0;
  let s = 0;
  for (const n of names) {
    if (cn === n) return 3;
    if (cn.includes(n) || n.includes(cn)) s = Math.max(s, 2);
  }
  return s;
}
function scoreCandidate(c, r) {
  if (!inChina(c.lat, c.lng)) return null;
  const ns = nameScoreOf(c.name, r);
  const stateOk = c.state ? normProv(c.state) === normProv(r.province) : ns === 3;
  const cityOk = c.city && r.city && (normCity(c.city) === normCity(r.city) || normCity(c.city).includes(normCity(r.city)) || normCity(r.city).includes(normCity(c.city)));
  if (!(stateOk && (ns >= 2 || (cityOk && ns >= 1)))) return null;
  const typeRank = c.osm_type === 'relation' ? 2 : c.osm_type === 'way' ? 1 : 0;
  return { rank: ns * 10 + (cityOk ? 4 : 0) + typeRank, ...c };
}
const bestMatch = (cands, r) => cands.map((c) => scoreCandidate(c, r)).filter(Boolean).sort((a, b) => b.rank - a.rank)[0] || null;

function stripPrefix(s, r) {
  const prefixes = [
    (r.province || '').replace(/(省|市|壮族自治区|回族自治区|维吾尔自治区|自治区)$/g, ''),
    (r.city || '').replace(/(市|州|盟|地区)$/g, ''),
    (r.district || '').replace(/(县|区|市)$/g, ''),
  ].filter((p) => p && p.length >= 2);
  let out = s;
  for (const p of prefixes) if (out.startsWith(p) && out.length > p.length + 2) out = out.slice(p.length);
  return out;
}
function queryVariants(r) {
  const names = [r.name_official, ...(r.aliases || []).slice(0, 4)];
  const list = [];
  for (const n of names) {
    const stripped = stripPrefix(n, r);
    list.push(stripped, normName(stripped));
    const core = normName(stripped);
    if (core && !/滑雪|冰雪/.test(core)) list.push(core + '滑雪场');
  }
  list.push(r.name_official);
  return [...new Set(list.filter((s) => s && s.length >= 2))].slice(0, 8);
}

const ck = JSON.parse(fs.readFileSync(LOG_PATH, 'utf8'));
const log = ck.log;
const patchById = new Map(JSON.parse(fs.readFileSync(PATCH_PATH, 'utf8')).resorts.map((p) => [p.id, p]));
const resortById = new Map(resorts.map((r) => [r.id, r]));
const targets = log.filter((e) => e.status === 'missing' || e.status === 'timeout');
console.log(`pass4 targets: ${targets.length}`);

function checkpoint() {
  fs.writeFileSync(PATCH_PATH, JSON.stringify({ resorts: [...patchById.values()] }, null, 2));
  const stats = {};
  for (const e of log) stats[e.status] = (stats[e.status] || 0) + 1;
  fs.writeFileSync(LOG_PATH, JSON.stringify({ stats, missing: log.filter((e) => e.status === 'missing' || e.status === 'timeout').map((e) => ({ id: e.id, name: e.name, province: e.province })), log }, null, 2));
  return stats;
}

let done = 0, newly = 0;
for (const e of targets) {
  const r = resortById.get(e.id);
  let best = null, usedQuery = null;
  try {
    const result = await Promise.race([
      (async () => {
        for (const q of queryVariants(r)) {
          const m = bestMatch(await nominatimQuery(q), r);
          if (m) return { m, q };
        }
        return null;
      })(),
      sleep(240000).then(() => null),
    ]);
    if (result) { best = result.m; usedQuery = result.q; }
  } catch { /* keep missing */ }
  if (best) {
    e.status = 'matched'; e.method = 'nominatim-pass4'; e.query = usedQuery;
    e.chosen = { name: best.name, state: best.state, city: best.city, lat: best.lat, lng: best.lng, osm: `${best.osm_type}/${best.osm_id}` };
    patchById.set(r.id, { id: r.id, location: { lat: +best.lat.toFixed(6), lng: +best.lng.toFixed(6), system: 'WGS84', source: `OpenStreetMap (nominatim, ${best.osm_type}/${best.osm_id}, query="${usedQuery}")` } });
    newly++;
  }
  done++;
  if (done % 10 === 0) {
    const s = checkpoint();
    console.log(`pass4 ${done}/${targets.length} | new:${newly} | matched:${s.matched} missing:${s.missing}`);
  }
}
const s = checkpoint();
console.log(`PASS4 DONE | new:${newly} | matched:${s.matched} converted:${s.converted} kept:${s.kept_existing_wgs84} missing:${s.missing}`);
console.log('still missing:', JSON.stringify(log.filter((x) => x.status === 'missing' || x.status === 'timeout').map((x) => x.id)));