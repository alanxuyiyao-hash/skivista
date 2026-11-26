import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const GEODIR = path.join(ROOT, 'data', 'raw', 'osm_geometry');
const { trails, lifts } = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'trails_lifts.json'), 'utf8'));
const resorts = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'resorts.json'), 'utf8'));
const resortList = resorts.resorts || resorts;
const centers = new Map();
for (const r of resortList) if (r.location?.lat != null) centers.set(r.id, { lat: r.location.lat, lng: r.location.lng });
const geoFiles = fs.readdirSync(GEODIR).filter((x) => x.endsWith('.json'));
const geoCenters = geoFiles.map((f) => ({ id: f.replace('.json', ''), c: centers.get(f.replace('.json', '')) })).filter((x) => x.c);
const dist2 = (a, b) => {
  const alng = a.lng ?? a.lon, blng = b.lng ?? b.lon;
  return (a.lat - b.lat) ** 2 + ((alng - blng) * Math.cos(a.lat * Math.PI / 180)) ** 2;
};
const CN_NUM = { 一: '1', 二: '2', 三: '3', 四: '4', 五: '5', 六: '6', 七: '7', 八: '8', 九: '9', 十: '10' };
const normBase = (s) => (s || '').toLowerCase().replace(/\s/g, '')
  .replace(/[一二三四五六七八九十]/g, (c) => CN_NUM[c] || c)
  .replace(/雪道|滑雪道|号道|号|道$|piste|run|trail/g, '')
  .replace(/^([0-9]{1,2})(初级|中级|高级|中高级)/, '$2$1')
  .replace(/猫跳(初级|中级|高级)/, '$1猫跳');
const norm = (s) => normBase(s).replace(/^[a-z][0-9]{1,2}[-\s]*(?=[\u4e00-\u9fff]{2})/, '');
const trailsByResort = new Map();
for (const t of trails) {
  if (!trailsByResort.has(t.resort_id)) trailsByResort.set(t.resort_id, []);
  trailsByResort.get(t.resort_id).push(t);
}

const DIFF_MAP = { novice: 'beginner', easy: 'beginner', intermediate: 'intermediate', advanced: 'advanced', expert: 'expert', freeride: 'expert' };

function wayLength(geom) {
  let m = 0;
  for (let i = 1; i < geom.length; i++) {
    const a = geom[i - 1], b = geom[i];
    const dLat = (b.lat - a.lat) * Math.PI / 180, dLon = (b.lon - a.lon) * Math.PI / 180;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
    m += 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  }
  return m;
}

// Verified EN→CN aliases (Yabuli official WeChat via sohu 990300156/851534370; zodiac/dance names self-evident)
const ALIASES = {
  'yabuli-sun-mountain': {
    'happy ave': '幸福大道', 'champion': '挑战之道', 'challenger': '挑战之道',
    'snow ballet': '雪上芭蕾', 'coral': '红珊瑚', 'amber': '黄琥珀',
    'jade': '绿翡翠', 'ruby': '蓝宝石', 'crystal': '紫水晶',
  },
  'cuiyunshan-galaxy': {
    'virgo': '处女座', 'scorpio': '天蝎座', 'capricorn': '摩羯座', 'leo': '狮子座',
    'aries': '白羊座', 'cancer': '巨蟹座', 'taurus': '金牛座', 'sagittarius': '射手座',
    'gemini': '双子座', 'libra': '天秤座', 'aquarius': '水瓶座', 'pisces': '双鱼座',
  },
  'thaiwoo': { 'fox trot': '狐步', 'shuffle': '曳步' },
  'beidahu': { '公园雪道': '阳光公园' },
  'vanke-songhuahu': { 'a-f connect': 'A-F连接道', 'c/a zone connecting trail': 'C/A区连接道（17A）' },
  // 拾雪川2026-27官方重新编号：OSM旧名 A2青川→A4、A3飞鸟→A7、A4风谷→A6、A6月弦→A8
  'shixuechuan': { 'a2 青川': 'A4-青川', 'a3 飞鸟': 'A7-飞鸟', 'a4 风谷': 'A6-风谷', 'a6 月弦': 'A8-月弦' },
  'wanlong': { '9 祥龙道': '翔龙道', '祥龙道': '翔龙道' },
  'wanda-changbaishan': { '隧道（e1）': '隧道' },
  'duolemeidi': { 'f 帕尔马道': '帕尔玛', 'j 比萨森林道': '比萨树林公园' },
  'nanshan': { 'e1-波浪练习': '波浪道练习道', 'a6单板初级道': '单板初学者教学1区', 'a7单板初级道': '单板初学者教学2区' },
  // 云顶地形公园与雪道共用走廊（官方id=239：6D坡面障碍技巧=金莲花、6E U型场地=银莲花）
  'genting-secret-garden': { '坡面障碍技巧': '金莲花', 'u型池': '银莲花' },
};
const codeOf = (s) => { const m = (s || '').match(/^([0-9]{1,2}[A-Za-z]?|[A-Za-z][0-9]{1,2})(?=[\s\-–—（(]|[\u4e00-\u9fff]|$)/); return m ? m[1].toLowerCase() : ''; };

function matchTrail(piste, list, rid, mid) {
  const aliasKey = (piste.name || '').toLowerCase().trim().replace(/^[0-9]{1,2}\s*[-–—]?\s*/, '');
  const alias = rid && ALIASES[rid] ? ALIASES[rid][aliasKey] : null;
  const pname = alias || piste.name;
  const pnFull = normBase(pname), pn = norm(pname), pr = norm(piste.ref);
  const pcode = codeOf(pname) || codeOf(piste.ref);
  let best = null, bestScore = 0;
  for (const t of list) {
    const tnFull = normBase(t.name), tn = norm(t.name), tnum = norm(t.number);
    const tcode = codeOf(t.number) || codeOf(t.name);
    let s = 0;
    if (pnFull && tnFull && pnFull === tnFull) s = 4;
    else if (pr && tnum && pr === tnum) s = 4;
    else if (pcode && tcode && pcode === tcode) s = 4;
    else if (pn && tn && pn === tn) s = 3.8;
    else if (pr && tn && pr === tn) s = 3.5;
    else if (pn && tnum && pn === tnum) s = 3.5;
    else if (pn && tn && pn.length >= 2 && tn.length >= 2 && (pn.includes(tn) || tn.includes(pn))) s = 2;
    if (s > bestScore) { best = t; bestScore = s; }
  }
  if (bestScore < 2) return null;
  // Code-only matches (no name agreement) require this resort to be the nearest
  // center: adjacent resorts share codes (fulong/shixuechuan A1-A8, 1.4km apart).
  if (bestScore === 4 && mid && pnFull !== normBase(best.name) && !(pr && pr === norm(best.number))) {
    const c = centers.get(rid);
    if (c) { const d = dist2(mid, c); for (const [oid, oc] of centers) if (oid !== rid && dist2(mid, oc) < d) return null; }
  }
  return { trail: best, score: bestScore };
}

const belongsHere = (el, rid) => {
  const p = { name: el.tags?.name || el.tags?.['piste:name'] || '', ref: el.tags?.['piste:ref'] || '' };
  const mid = el.geometry[Math.floor(el.geometry.length / 2)];
  if (p.name || p.ref) {
    const owners = geoCenters.filter((o) => matchTrail(p, trailsByResort.get(o.id) || [], o.id, mid));
    if (owners.length === 1 && owners[0].id !== rid) return false;
  }
  const here = centers.get(rid);
  if (!here) return true;
  const dHere = dist2(mid, here);
  for (const o of geoCenters) if (o.id !== rid && dist2(mid, o.c) < dHere) return false;
  return true;
};

// Global way collection: bbox caches overlap between neighbouring resorts, so each
// way is owned by exactly one resort. Geometry/tags come from the cache whose resort
// center is nearest the way (replicas can return different snapshots of the same way).
const allWays = new Map();
const liftsByResort = new Map();
for (const f of geoFiles) {
  const rid = f.replace('.json', '');
  const j = JSON.parse(fs.readFileSync(path.join(GEODIR, f), 'utf8'));
  const ways = j.elements.filter((e) => e.type === 'way' && e.tags?.['piste:type'] && e.tags['piste:type'] !== 'ski_jump' && e.geometry?.length >= 2);
  liftsByResort.set(rid, j.elements.filter((e) => e.type === 'way' && e.tags?.aerialway && e.tags.aerialway !== 'station' && e.geometry?.length >= 2));
  const c = centers.get(rid);
  for (const w of ways) {
    const mid = w.geometry[Math.floor(w.geometry.length / 2)];
    const d = c ? dist2(mid, c) : Infinity;
    const prev = allWays.get(w.id);
    if (prev && prev.geomDist <= d) { prev.caches.add(rid); continue; }
    const name = w.tags.name || w.tags['piste:name'] || '', ref = w.tags['piste:ref'] || w.tags.alt_name || '';
    allWays.set(w.id, {
      name, ref, difficulty: w.tags['piste:difficulty'] || '', type: w.tags['piste:type'],
      len: Math.round(wayLength(w.geometry)), osm_id: w.id,
      mid, geomDist: d,
      matches: new Map(), caches: new Set([...(prev?.caches || []), rid]),
    });
  }
}
// Match every way against ALL resorts' trails (a way may sit in a neighbour's cache).
for (const p of allWays.values()) {
  for (const [rid, list] of trailsByResort) {
    const m = matchTrail({ name: p.name, ref: p.ref }, list, rid, p.mid);
    if (m) p.matches.set(rid, { tid: m.trail.id, score: m.score });
  }
}
const ownerOf = (p) => {
  // Name matches only count when the way is plausibly inside that resort (~0.12° bbox);
  // otherwise identical trail codes at different resorts (H1/H5) would steal ways.
  const near = [...p.matches.entries()].filter(([rid]) => { const c = centers.get(rid); return c && dist2(p.mid, c) < 0.12 ** 2; });
  // A unique strong name match beats code-only collisions at adjacent resorts
  // (fulong/shixuechuan share A1-A8 codes 1.4km apart).
  const named = near.filter(([, m]) => m.score >= 3.5);
  if (named.length === 1) return named[0][0];
  if (near.length === 1) return near[0][0];
  // Pool = ALL resorts with coords (not just cached ones): ways belonging to an
  // uncached neighbour must not be absorbed by the nearest cached resort.
  let best = null, bestD = Infinity;
  for (const [rid, c] of centers) { const d = dist2(p.mid, c); if (d < bestD) { bestD = d; best = rid; } }
  return best;
};
for (const p of allWays.values()) p.owner = ownerOf(p);

const report = { generated: new Date().toISOString().slice(0, 10), resorts: {}, totals: {} };
let totMatched = 0, totOurs = 0, totDiffMismatch = 0, totLenMismatch = 0, totOsmOnly = 0;

for (const f of geoFiles) {
  const rid = f.replace('.json', '');
  const list = trailsByResort.get(rid) || [];
  const owned = [...allWays.values()].filter((p) => p.owner === rid);
  const aerialways = liftsByResort.get(rid).filter((e) => belongsHere(e, rid));

  const matchedByTrail = new Map();
  for (const p of owned) {
    if (p.type !== 'downhill' && p.type !== 'snow_park' && !p.name) continue;
    const tid = p.matches.get(rid)?.tid;
    if (!tid) continue;
    const t = list.find((x) => x.id === tid);
    if (!matchedByTrail.has(tid)) matchedByTrail.set(tid, { trail_id: tid, name: t.name, ours_difficulty: t.difficulty_official, ours_length: t.length_m, osm_difficulty: DIFF_MAP[p.difficulty] || p.difficulty || null, osm_segments: [], osm_length: 0 });
    const m = matchedByTrail.get(tid);
    m.osm_segments.push(p.osm_id);
    m.osm_length += p.len;
    if (p.difficulty && DIFF_MAP[p.difficulty] && m.osm_difficulty !== DIFF_MAP[p.difficulty]) m.osm_difficulty = DIFF_MAP[p.difficulty];
  }

  const matched = [...matchedByTrail.values()].map((m) => {
    const flags = [];
    if (m.osm_difficulty && !['unknown', 'terrain_park', 'moguls', 'park'].includes(m.ours_difficulty) && m.osm_difficulty !== m.ours_difficulty) flags.push('difficulty_mismatch');
    if (m.ours_length && m.osm_length > 0) {
      m.length_ratio = +(m.osm_length / m.ours_length).toFixed(2);
      if (m.length_ratio < 0.6 || m.length_ratio > 1.6) flags.push('length_mismatch');
    }
    return { ...m, flags };
  });
  const oursOnly = list.filter((t) => !matchedByTrail.has(t.id)).map((t) => ({ trail_id: t.id, name: t.name, difficulty: t.difficulty_official, length_m: t.length_m }));
  const osmOnly = owned.filter((p) => !p.matches.has(rid) && (p.name || p.ref))
    .map((p) => { const { mid, matches, caches, owner, ...rest } = p; return { ...rest, assigned_by: p.matches.size === 1 ? 'name' : 'nearest_center' }; })
    .sort((a, b) => b.len - a.len);

  const diffM = matched.filter((m) => m.flags.includes('difficulty_mismatch'));
  const lenM = matched.filter((m) => m.flags.includes('length_mismatch'));
  report.resorts[rid] = {
    ours_trails: list.length, osm_piste_ways: owned.length, osm_aerialways: aerialways.length, ours_lifts: lifts.filter((l) => l.resort_id === rid).length,
    matched: matched.length, geometry_coverage: list.length ? +(matched.length / list.length).toFixed(2) : 0,
    difficulty_mismatches: diffM, length_mismatches: lenM, osm_only_pistes: osmOnly, ours_without_geometry: oursOnly, matched_detail: matched,
  };
  totMatched += matched.length; totOurs += list.length; totDiffMismatch += diffM.length; totLenMismatch += lenM.length; totOsmOnly += osmOnly.length;
  console.log(`${rid.padEnd(24)} ours:${String(list.length).padStart(3)} osmWays:${String(owned.length).padStart(3)} matched:${String(matched.length).padStart(3)} cov:${(report.resorts[rid].geometry_coverage * 100).toFixed(0).padStart(3)}% diffMis:${diffM.length} lenMis:${lenM.length}`);
}

report.totals = { ours_trails: totOurs, matched_with_geometry: totMatched, coverage: +(totMatched / totOurs).toFixed(2), osm_only_pistes: totOsmOnly, difficulty_mismatches: totDiffMismatch, length_mismatches: totLenMismatch };
fs.writeFileSync(path.join(ROOT, 'data', 'osm_crosscheck.json'), JSON.stringify(report, null, 2));
console.log('TOTALS:', JSON.stringify(report.totals));
for (const [rid, r] of Object.entries(report.resorts)) if (r.osm_only_pistes.length) console.log(`osmOnly ${rid.padEnd(24)} ${r.osm_only_pistes.length}`);