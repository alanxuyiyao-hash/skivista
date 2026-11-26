import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUTDIR = path.join(ROOT, 'data', 'raw', 'osm_geometry');
fs.mkdirSync(OUTDIR, { recursive: true });
const { trails } = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'trails_lifts.json'), 'utf8'));
const resorts = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'resorts.json'), 'utf8')).resorts;
const ids = [...new Set(trails.map((t) => t.resort_id))];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const MIRRORS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.osm.jp/api/interpreter',
];

async function overpass(query) {
  for (let round = 0; round < 3; round++) {
    for (const m of MIRRORS) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 85000);
      try {
        const res = await Promise.race([
          fetch(m, { method: 'POST', headers: { 'User-Agent': '3D-ski-terrain-research/1.0', 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(query), signal: ctrl.signal }),
          sleep(90000).then(() => { throw new Error('watchdog'); }),
        ]);
        const text = await res.text();
        if (text.trim().startsWith('{')) return JSON.parse(text);
        console.log(`  ${m} -> ${text.slice(0, 60).replace(/\n/g, ' ')}`);
      } catch (e) { console.log(`  ${m} -> ${e.message}`); }
      finally { clearTimeout(timer); ctrl.abort(); }
      await sleep(2000);
    }
    console.log(`  round ${round + 1} failed, backoff ${15 * (round + 1)}s`);
    await sleep(15000 * (round + 1));
  }
  return null;
}

let ok = 0, fail = 0;
for (const id of ids) {
  const out = path.join(OUTDIR, `${id}.json`);
  if (fs.existsSync(out)) { console.log(`skip ${id} (cached)`); ok++; continue; }
  const r = resorts.find((x) => x.id === id);
  if (!r?.location?.lat) { console.log(`skip ${id} (no coords)`); fail++; continue; }
  const d = 0.09;
  const bbox = `${(r.location.lat - d).toFixed(4)},${(r.location.lng - d).toFixed(4)},${(r.location.lat + d).toFixed(4)},${(r.location.lng + d).toFixed(4)}`;
  const q = `[out:json][timeout:80];(way["piste:type"](${bbox});relation["piste:type"](${bbox});way["aerialway"](${bbox}););out geom tags;`;
  console.log(`fetch ${id} bbox=${bbox}`);
  const j = await overpass(q);
  if (j?.elements) {
    fs.writeFileSync(out, JSON.stringify(j));
    const pistes = j.elements.filter((e) => e.tags?.['piste:type']);
    const lifts = j.elements.filter((e) => e.tags?.aerialway);
    console.log(`  OK: ${pistes.length} pistes, ${lifts.length} aerialways`);
    ok++;
  } else { console.log(`  FAILED ${id}`); fail++; }
  await sleep(3000);
}
console.log(`DONE ok:${ok} fail:${fail}`);