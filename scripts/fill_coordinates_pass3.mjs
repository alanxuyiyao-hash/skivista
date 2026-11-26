import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const resorts = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'resorts.json'), 'utf8')).resorts;
const LOG_PATH = path.join(ROOT, 'data', 'raw', 'geocode_log.json');
const PATCH_PATH = path.join(ROOT, 'data', 'raw', 'resorts_coords_patch.json');
const OSM_PATH = path.join(ROOT, 'data', 'raw', 'osm_ski_china.json');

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
const dist2 = (a, b) => (a.lat - b.lat) ** 2 + (a.lng - b.lng) ** 2;

async function fetchJson(url, timeoutMs = 15000, headers = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs - 1000);
  const watchdog = sleep(timeoutMs).then(() => { throw new Error('watchdog'); });
  try {
    const res = await Promise.race([fetch(url, { headers, signal: ctrl.signal }), watchdog]);
    if (res.status === 429 || res.status >= 500) return { retry: true };
    if (!res.ok) return null;
    return await Promise.race([res.json(), sleep(8000).then(() => null)]);
  } catch { return null; } finally { clearTimeout(timer); ctrl.abort(); }
}

async function photonQuery(q) {
  const url = 'https://photon.komoot.io/api/?' + new URLSearchParams({ q, limit: '6' });
  let j = await fetchJson(url);
  if (j?.retry) { await sleep(3000); j = await fetchJson(url); }
  await sleep(350);
  if (!j?.features) return [];
  return j.features.filter((f) => f.properties?.countrycode === 'CN' && f.geometry?.type === 'Point').map((f) => ({
    name: f.properties.name || '', state: f.properties.state || '', city: f.properties.city || f.properties.district || '',
    lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0], osm_type: f.properties.osm_type, osm_id: f.properties.osm_id, via: 'photon',
  }));
}

async function nominatimQuery(q) {
  const url = 'https://nominatim.openstreetmap.org/search?' + new URLSearchParams({ q, format: 'jsonv2', countrycodes: 'cn', addressdetails: '1', limit: '5' });
  let j = await fetchJson(url, 20000, { 'User-Agent': '3D-ski-terrain-research/1.0 (ski resort coordinate lookup)' });
  if (j?.retry) { await sleep(6000); j = await fetchJson(url, 20000, { 'User-Agent': '3D-ski-terrain-research/1.0 (ski resort coordinate lookup)' }); }
  await sleep(1100);
  if (!Array.isArray(j)) return [];
  return j.map((x) => ({
    name: x.name || x.display_name?.split(',')[0] || '', state: x.address?.state || '', city: x.address?.city || x.address?.town || x.address?.county || '',
    lat: parseFloat(x.lat), lng: parseFloat(x.lon), osm_type: x.osm_type, osm_id: x.osm_id, via: 'nominatim',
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
  const stateOk = c.state ? normProv(c.state) === normProv(r.province) : (ns === 3);
  const cityOk = c.city && r.city && (normCity(c.city) === normCity(r.city) || normCity(c.city).includes(normCity(r.city)) || normCity(r.city).includes(normCity(c.city)));
  if (!(stateOk && (ns >= 2 || (cityOk && ns >= 1)))) return null;
  const typeRank = /relation/i.test(c.osm_type || '') ? 2 : /way|^W$/i.test(c.osm_type || '') ? 1 : 0;
  return { rank: ns * 10 + (cityOk ? 4 : 0) + typeRank, ...c };
}
const bestMatch = (cands, r) => cands.map((c) => scoreCandidate(c, r)).filter(Boolean).sort((a, b) => b.rank - a.rank)[0] || null;

// ---- OSM bulk candidates (clustered) ----
const osm = JSON.parse(fs.readFileSync(OSM_PATH, 'utf8')).elements
  .filter((e) => e.tags && (e.tags.name || e.tags['name:zh']) && (e.lat != null || e.center))
  .map((e) => ({
    name: e.tags['name:zh'] || e.tags.name, alt: e.tags.alt_name || e.tags.official_name || '',
    lat: e.lat ?? e.center.lat, lng: e.lon ?? e.center.lon,
    osm_type: e.type, osm_id: e.id, via: 'overpass-bulk',
    state: e.tags['addr:province'] || '', city: e.tags['addr:city'] || '',
  }));
const clusters = [];
for (const c of osm) {
  const hit = clusters.find((cl) => normName(cl.name) === normName(c.name) && dist2(cl, c) < 0.0004);
  if (hit) { if ((c.osm_type === 'relation' ? 2 : c.osm_type === 'way' ? 1 : 0) > (hit.osm_type === 'relation' ? 2 : hit.osm_type === 'way' ? 1 : 0)) Object.assign(hit, c); }
  else clusters.push({ ...c });
}
console.log(`osm bulk: ${osm.length} elements -> ${clusters.length} clusters`);

function localMatch(r) {
  const scored = clusters.map((c) => {
    const ns = Math.max(nameScoreOf(c.name, r), nameScoreOf(c.alt, r));
    if (ns < 2) return null;
    if (c.state && normProv(c.state) !== normProv(r.province)) return null;
    return { ...c, ns };
  }).filter(Boolean);
  if (!scored.length) return null;
  const exact = scored.filter((c) => c.ns === 3);
  const pool = exact.length ? exact : scored;
  const distinct = [];
  for (const c of pool.sort((a, b) => b.ns - a.ns)) {
    if (!distinct.some((d) => dist2(d, c) < 0.0004)) distinct.push(c);
  }
  if (distinct.length === 1) return distinct[0];
  return { ambiguous: distinct };
}

// ---- checkpoint ----
const ck = JSON.parse(fs.readFileSync(LOG_PATH, 'utf8'));
const log = ck.log;
const patchById = new Map(JSON.parse(fs.readFileSync(PATCH_PATH, 'utf8')).resorts.map((p) => [p.id, p]));
const resortById = new Map(resorts.map((r) => [r.id, r]));
const targets = log.filter((e) => e.status === 'missing' || e.status === 'timeout');
console.log(`pass3 targets: ${targets.length}`);

function checkpoint() {
  fs.writeFileSync(PATCH_PATH, JSON.stringify({ resorts: [...patchById.values()] }, null, 2));
  const stats = {};
  for (const e of log) stats[e.status] = (stats[e.status] || 0) + 1;
  fs.writeFileSync(LOG_PATH, JSON.stringify({ stats, missing: log.filter((e) => e.status === 'missing' || e.status === 'timeout').map((e) => ({ id: e.id, name: e.name, province: e.province })), log }, null, 2));
  return stats;
}
function recordMatch(e, r, best, method, query) {
  e.status = 'matched'; e.method = method; e.query = query || null;
  e.chosen = { name: best.name, state: best.state, city: best.city, lat: best.lat, lng: best.lng, osm: `${best.osm_type}/${best.osm_id}` };
  patchById.set(r.id, { id: r.id, location: { lat: +best.lat.toFixed(6), lng: +best.lng.toFixed(6), system: 'WGS84', source: `OpenStreetMap (${best.via}, ${best.osm_type}/${best.osm_id}${query ? `, query="${query}"` : ''})` } });
}

const BRANDS = /^(中旅|万科|万达|融创|热雪奇迹|华发|乔波|际华|鲁能|华美胜地|华美|绿地|恒大|碧桂园)/;
function queryVariants(r) {
  const core = normName(r.name_official);
  const list = [r.name_official, core, core && !/滑雪/.test(core) ? core + '滑雪场' : null,
    r.name_official.replace(BRANDS, ''), ...(r.aliases || []).slice(0, 4),
    ...(r.aliases || []).slice(0, 3).map(normName).filter((a) => a && a !== core)];
  return [...new Set(list.filter(Boolean))].slice(0, 7);
}

let done = 0, newLocal = 0, newPhoton = 0, newNomi = 0;
for (const e of targets) {
  const r = resortById.get(e.id);
  try {
    const work = (async () => {
      const lm = localMatch(r);
      if (lm && !lm.ambiguous) {
        if (lm.state) { recordMatch(e, r, lm, 'overpass-bulk'); newLocal++; return; }
        const verify = bestMatch(await photonQuery(r.city ? `${r.city} ${r.name_official}` : r.name_official), r);
        if (!verify || dist2(verify, lm) < 0.0025) { recordMatch(e, r, lm, 'overpass-bulk'); newLocal++; return; }
      }
      for (const q of queryVariants(r)) {
        const m = bestMatch(await photonQuery(q), r);
        if (m) { recordMatch(e, r, m, 'photon-pass3', q); newPhoton++; return; }
      }
      if (lm?.ambiguous) {
        const near = lm.ambiguous.map((c) => ({ ...c, via: 'overpass-bulk' }));
        const m = bestMatch(near, r);
        if (m && m.state) { recordMatch(e, r, m, 'overpass-bulk-addr'); return; }
      }
      for (const q of queryVariants(r).slice(0, 4)) {
        const m = bestMatch(await nominatimQuery(q), r);
        if (m) { recordMatch(e, r, m, 'nominatim-pass3', q); newNomi++; return; }
      }
    })();
    await Promise.race([work, sleep(240000)]);
  } catch { /* keep missing */ }
  done++;
  if (done % 10 === 0) {
    const s = checkpoint();
    console.log(`pass3 ${done}/${targets.length} | local:${newLocal} photon:${newPhoton} nomi:${newNomi} | matched:${s.matched} missing:${s.missing}`);
  }
}
const s = checkpoint();
console.log(`PASS3 DONE | local:${newLocal} photon:${newPhoton} nomi:${newNomi} | matched:${s.matched} converted:${s.converted} kept:${s.kept_existing_wgs84} missing:${s.missing}`);
console.log('still missing:', JSON.stringify(log.filter((x) => x.status === 'missing' || x.status === 'timeout').map((x) => x.id)));