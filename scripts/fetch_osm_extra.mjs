import fs from 'node:fs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MIRRORS = ['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter','https://overpass.private.coffee/api/interpreter'];
const resorts = JSON.parse(fs.readFileSync('data/resorts.json','utf8')).resorts;
const ids = process.argv.slice(2);
async function overpass(q) {
  for (let round = 0; round < 3; round++) {
    for (const m of MIRRORS) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 85000);
      try {
        const res = await fetch(m, { method: 'POST', headers: { 'User-Agent': '3D-ski-terrain-research/1.0', 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q), signal: ctrl.signal });
        const text = await res.text();
        if (text.trim().startsWith('{')) return JSON.parse(text);
        console.log(' ', m, '->', text.slice(0, 60).replace(/\n/g, ' '));
      } catch (e) { console.log(' ', m, '->', e.message); }
      finally { clearTimeout(timer); ctrl.abort(); }
      await sleep(2000);
    }
    await sleep(15000 * (round + 1));
  }
  return null;
}
for (const id of ids) {
  const out = `data/raw/osm_geometry/${id}.json`;
  if (fs.existsSync(out)) { console.log('skip', id); continue; }
  const r = resorts.find((x) => x.id === id);
  if (!r?.location?.lat) { console.log('no coords', id); continue; }
  const d = 0.09;
  const bbox = `${(r.location.lat - d).toFixed(4)},${(r.location.lng - d).toFixed(4)},${(r.location.lat + d).toFixed(4)},${(r.location.lng + d).toFixed(4)}`;
  const q = `[out:json][timeout:80];(way["piste:type"](${bbox});relation["piste:type"](${bbox});way["aerialway"](${bbox}););out geom tags;`;
  console.log('fetch', id, bbox);
  const j = await overpass(q);
  if (j?.elements) {
    fs.writeFileSync(out, JSON.stringify(j));
    console.log('  OK:', j.elements.filter((e) => e.tags?.['piste:type']).length, 'pistes,', j.elements.filter((e) => e.tags?.aerialway).length, 'lifts');
  } else console.log('  FAILED', id);
  await sleep(3000);
}
