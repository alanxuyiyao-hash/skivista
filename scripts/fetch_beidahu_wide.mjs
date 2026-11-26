import fs from 'node:fs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MIRRORS = ['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter','https://overpass.private.coffee/api/interpreter'];
const bbox = '43.3000,126.5000,43.5200,126.7800';
const q = `[out:json][timeout:80];(way["piste:type"](${bbox});relation["piste:type"](${bbox});way["aerialway"](${bbox}););out geom tags;`;
for (let round = 0; round < 3; round++) {
  for (const m of MIRRORS) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 85000);
    try {
      const res = await fetch(m, { method: 'POST', headers: { 'User-Agent': '3D-ski-terrain-research/1.0', 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q), signal: ctrl.signal });
      const text = await res.text();
      if (text.trim().startsWith('{')) {
        const j = JSON.parse(text);
        const pistes = j.elements.filter((e) => e.tags?.['piste:type']);
        const lifts = j.elements.filter((e) => e.tags?.aerialway);
        console.log(`OK ${m}: ${pistes.length} pistes, ${lifts.length} lifts`);
        fs.writeFileSync('data/raw/osm_geometry/beidahu_wide.json', JSON.stringify(j));
        process.exit(0);
      }
      console.log(m, '->', text.slice(0, 80).replace(/\n/g, ' '));
    } catch (e) { console.log(m, '->', e.message); }
    finally { clearTimeout(timer); ctrl.abort(); }
    await sleep(2000);
  }
  await sleep(15000 * (round + 1));
}
console.log('FAILED');
process.exit(1);
