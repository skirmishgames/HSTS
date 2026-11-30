// Used by tools/add_fan_scenario.py. Opens the scenario designer, loads a scenario file, and prints JSON with
// the fan made document (toDoc), the product codes it needs, and the map picture as a PNG data URL.
// Usage: node tools/fan_render.js <base url> <scenario.json>
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const [base, file] = process.argv.slice(2);
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1400, height: 1000 } });
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(base + 'design.html');
  await p.waitForFunction(() => window.HTS_DESIGN && window.HTS_MAPS_UI);
  const out = await p.evaluate(async d => {
    window.HTS_DESIGN.load(d);
    const im = await window.HTS_DESIGN.mapImage(2000, 'image/png');
    const doc = window.HTS_DESIGN.toDoc(null);
    doc.mapCap = window.HTS_DESIGN.toDoc('x', 1, 1).scn.maps[0].cap;
    return { doc, products: window.HTS_DESIGN.products(), clean: window.HTS_DESIGN.get(), png: im && im.src, w: im && im.w, h: im && im.h };
  }, data);
  await b.close();
  if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
  process.stdout.write(JSON.stringify(out));
})();
