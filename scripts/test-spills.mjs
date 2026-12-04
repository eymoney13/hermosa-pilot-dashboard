// Sewage spill detection and override (lib/spills.ts). Pure functions only.
//   npm run test:spills
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import vm from "node:vm";

const load = (file, mocks = {}) => {
  const m = { exports: {} };
  const js = ts.transpileModule(readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(`(function(require,module,exports){${js}\n})`, { Math, Date, JSON, Object, Array, String, Number, RegExp, Map, Set })(
    (name) => { if (name in mocks) return mocks[name]; throw Error(`unmocked ${name}`); }, m, m.exports);
  return m.exports;
};
const geo = load("lib/geo.ts");
const spills = load("lib/spills.ts", { "./geo": geo });
const { classifyNewsItem, activeSpills, spillImpacts, applySpillOverrides } = spills;

let n = 0;
const check = (label, fn) => { fn(); console.log(`ok ${++n} - ${label}`); };
const item = (title, snippet, published, url = `https://example.com/${Math.random()}`) => ({ id: url, title, url, source: "Example News", published, snippet });
const day = (date, probability, status = "Normal") => ({ date, probability, status, drivers: [{ factor: "Solar radiation", direction: "decreasing risk" }] });
const beach = (code, latitude, longitude) => ({
  code, name: code, latitude, longitude, predictionDate: "2026-12-04", probability: 0.1, status: "Normal", verdict: "Good",
  factors: ["Solar radiation"], drivers: [{ factor: "Solar radiation", direction: "decreasing risk" }],
  pastDays: [day("2026-12-03", 0.12)], forecast: [day("2026-12-05", 0.1), day("2026-12-06", 0.08)],
});
// Our covered stations, real coordinates (public/data/southbay/nowcast_latest.csv).
const surfrider = beach("DPH 002B", 34.0368898, -118.676899);
const hermosaN = beach("DHS114", 33.8715, -118.407);
const hermosaS = beach("DHS115", 33.8522, -118.399);
const manhattan = beach("DHS113", 33.8945, -118.418);
const seal = beach("OSB04", 33.7372, -118.102);
const beaches = [surfrider, manhattan, hermosaN, hermosaS, seal];
const run = (items) => {
  const reports = items.map(classifyNewsItem).filter(Boolean);
  const impacts = spillImpacts(activeSpills(reports), beaches);
  return { reports, impacts, out: applySpillOverrides(beaches, impacts) };
};

const malibu = [
  item("LACo Health Officials Close Off Stretch of Malibu Coastline Due to Sewage Release", "Ocean water closure from the Ventura-Los Angeles county line to El Matador State Beach, including Leo Carrillo State Beach, Nicholas Canyon County Beach and El Pescador State Beach.", "2026-12-03T22:00:00Z"),
  item("Millions of gallons of sewage shut down Malibu, Ventura County beaches", "Sewage spill after a rainstorm closes beaches in Malibu and Ventura County.", "2026-12-04T14:00:00Z"),
];

check("Malibu closure (Dec 3-4): Surfrider gets the nearby notice, ~11 mi, prediction untouched", () => {
  const { impacts, out } = run(malibu);
  const s = impacts["DPH 002B"];
  assert.equal(s.tier, "nearby");
  assert.equal(s.vague, false);
  assert.match(s.place, /El Matador/);
  assert.ok(s.miles > 10 && s.miles < 12.5, `miles ${s.miles}`);
  const o = out.find((b) => b.code === "DPH 002B");
  assert.equal(o.status, "Normal");
  assert.equal(o.probability, 0.1);
  assert.equal(Object.keys(impacts).length, 1);
});

const hermosaSpill = item("Sewage spill closes Hermosa Beach Pier area", "Avoid water contact after a sewer line break.", "2026-12-04T10:00:00Z");
check("A spill at Hermosa overrides both Hermosa stations to high with the spill as factor #1", () => {
  const { impacts, out } = run([hermosaSpill]);
  for (const code of ["DHS114", "DHS115"]) {
    assert.equal(impacts[code].tier, "closure");
    const o = out.find((b) => b.code === code);
    assert.equal(o.status, "Not recommended");
    assert.equal(o.probability, 0.95);
    assert.equal(o.verdict, "Poor");
    assert.equal(o.drivers[0].factor, "Sewage spill");
    assert.equal(o.factors[0], "Sewage spill");
    assert.ok(o.forecast.every((d) => d.status === "Not recommended" && d.probability === 0.95 && d.drivers[0].factor === "Sewage spill"));
    assert.equal(o.pastDays[0].probability, 0.12, "past days are left as predicted");
  }
  assert.equal(impacts["DHS113"].tier, "nearby", "Manhattan is ~2.3 mi away: notice, no override");
  assert.equal(out.find((b) => b.code === "DHS113").status, "Normal");
  assert.equal(impacts["OSB04"], undefined);
});

check("A later reopening article clears the override", () => {
  const { impacts } = run([hermosaSpill, item("Hermosa Beach reopens after sewage spill", "Health officials lifted the closure after clean samples.", "2026-12-08T10:00:00Z")]);
  assert.equal(impacts["DHS114"], undefined);
  assert.equal(impacts["DHS115"], undefined);
});

check("A reopening older than the spill does not clear it", () => {
  const { impacts } = run([item("Hermosa Beach reopens after sewage spill", "", "2026-11-01T10:00:00Z"), hermosaSpill]);
  assert.equal(impacts["DHS114"].tier, "closure");
});

check("No reopening, two months on: still active (no time limit)", () => {
  const { reports } = run([hermosaSpill]);
  assert.equal(activeSpills(reports).length, 1);
});

check("Bare 'Malibu' mention only ever gives a nearby notice", () => {
  const { impacts, out } = run([item("Sewage spill reported in Malibu", "Officials are investigating.", "2026-12-04T10:00:00Z")]);
  assert.equal(impacts["DPH 002B"].tier, "nearby");
  assert.equal(impacts["DPH 002B"].vague, true);
  assert.equal(out.find((b) => b.code === "DPH 002B").status, "Normal");
});

check("'Malibu beaches reopen' clears a Leo Carrillo spill", () => {
  const { impacts } = run([...malibu, item("Malibu beaches reopen after sewage spill", "", "2026-12-15T10:00:00Z")]);
  assert.equal(impacts["DPH 002B"], undefined);
});

check("Non-spill water-quality and sewage stories are ignored", () => {
  const { reports } = run([
    item("Hermosa Beach gets an A+ on the beach report card", "Water quality was excellent this summer.", "2026-12-04T10:00:00Z"),
    item("Hyperion wastewater plant wins state funding", "The plant near Dockweiler will be upgraded.", "2026-12-04T10:00:00Z"),
  ]);
  assert.equal(reports.length, 0);
});

check("'Santa Monica Pier' is placed at the pier, not the vague city", () => {
  const r = classifyNewsItem(item("Sewage spill closes water near Santa Monica Pier", "", "2026-12-04T10:00:00Z"));
  assert.deepEqual([...r.places], ["santa-monica-beach"]);
});

check("A vague 'Malibu' report stays inside Malibu (not Will Rogers)", () => {
  const willRogers = beach("DHS103", 34.0348, -118.536);
  const reports = [classifyNewsItem(item("Sewage spills cause full closure of all Malibu beaches", "", "2026-12-04T10:00:00Z"))];
  const impacts = spillImpacts(activeSpills(reports), [surfrider, willRogers]);
  assert.equal(impacts["DPH 002B"].tier, "nearby");
  assert.equal(impacts["DHS103"], undefined);
});

check("Spilled volume is read from the article and becomes the factor's description", () => {
  assert.equal(spills.extractGallons("releasing roughly 3.9 million gallons of sewage per day into Calleguas Creek"), "roughly 3.9 million gallons");
  assert.equal(spills.extractGallons("an estimated 3.9 million gallons per day"), "an estimated 3.9 million gallons per day");
  assert.equal(spills.extractGallons("Millions of gallons of sewage shut down Malibu"), "millions of gallons");
  assert.equal(spills.extractGallons("about 1,200 gallons spilled; earlier 300 gallons"), "about 1,200 gallons");
  assert.equal(spills.extractGallons("Sewage spill closes beach"), null);
  const { out } = run([
    item("Sewage spill closes Hermosa Beach Pier area", "About 4,500 gallons of sewage spilled from a broken line.", "2026-12-04T10:00:00Z"),
    item("Hermosa Beach still closed after sewage spill", "Crews continue cleanup.", "2026-12-05T10:00:00Z"),
  ]);
  const d = out.find((b) => b.code === "DHS114").drivers[0];
  assert.equal(d.note, "Reports say about 4,500 gallons of sewage spilled, so the water is closed until tests show it is clean.");
});
