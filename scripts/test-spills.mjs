// Sewage spill detection and override (lib/spills.ts). Pure functions only.
//   npm run test:spills
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import vm from "node:vm";

const load = (file, mocks = {}) => {
  const m = { exports: {} };
  const js = ts.transpileModule(readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(`(function(require,module,exports){${js}\n})`, { Math, Date, JSON, Object, Array, String, Number, RegExp, Map, Set, URL })(
    (name) => { if (name in mocks) return mocks[name]; throw Error(`unmocked ${name}`); }, m, m.exports);
  return m.exports;
};
const geo = load("lib/geo.ts");
const spills = load("lib/spills.ts", { "./geo": geo });
const { classifyNewsItem, activeSpills, spillImpacts, applySpillOverrides } = spills;

let n = 0;
const check = (label, fn) => { fn(); console.log(`ok ${++n} - ${label}`); };
const item = (title, snippet, published, url = `https://publichealth.lacounty.gov/${Math.random()}`) => ({ id: url, title, url, source: "Example News", published, snippet });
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

check("A Long Beach spill stays on its side of Palos Verdes", () => {
  const redondo = beach("DHS116", 33.8321, -118.391);
  const cabrillo = beach("SMB-7-9", 33.70936, -118.28302);
  const reports = [classifyNewsItem(item("Sewage Spill Into LA River Prompts Beach Closures in Long Beach", "Closure of open coastal swimming areas west of the Belmont Pier after about 30,000 gallons of sewage.", "2026-12-04T00:42:18Z"))];
  const impacts = spillImpacts(activeSpills(reports), [redondo, hermosaN, hermosaS, manhattan, cabrillo, seal]);
  assert.deepEqual(Object.keys(impacts).sort(), ["OSB04", "SMB-7-9"]);
  assert.equal(impacts["OSB04"].tier, "nearby");
});

check("'Closed until it can reopen' is a closure, not a reopening", () => {
  for (const snippet of [
    "Beaches will remain closed until testing shows they can reopen.",
    "The closure will stay in place before officials reopen the beaches.",
    "Officials said beaches are expected to reopen next week.",
  ]) {
    assert.equal(classifyNewsItem(item("Sewage spills prompt beach closures across Ventura County, Malibu", snippet, "2026-12-04T15:00:00Z")).kind, "spill", snippet);
  }
  assert.equal(classifyNewsItem(item("Malibu beaches reopen after sewage spill", "", "2026-12-15T10:00:00Z")).kind, "reopen");
  assert.equal(classifyNewsItem(item("Health officials lift closure at Hermosa Beach after sewage spill", "", "2026-12-15T10:00:00Z")).kind, "reopen");
});

check("ABC7 and KTLA count when the headline is about the spill", () => {
  const lb = classifyNewsItem(item("Sewage spills trigger ocean water warnings along SoCal coastline - ABC7", "There are ocean water warnings due to sewage spills from a creek in Camarillo and near Belmont Pier.", "2026-12-04T20:24:00Z", "https://abc7.com/post/sewage-spills/20118699/"));
  assert.ok(lb && lb.places.includes("long-beach"));
  assert.ok(classifyNewsItem(item("Massive sewage spill closes beaches in Malibu", "", "2026-12-04T10:00:00Z", "https://ktla.com/news/local-news/x")));
  assert.equal(classifyNewsItem(item("Hermosa Beach reopens after sewage spill", "", "2026-12-15T10:00:00Z", "https://ktla.com/x")).kind, "reopen");
  // Another story whose page lists the spill headline in its sidebar.
  assert.equal(classifyNewsItem(item("Officers swarm Sherman Oaks neighborhood after burglary call - KTLA", "Massive sewage spill closes beaches in Malibu, Ventura · A sewage spill occurred", "2026-12-04T16:21:00Z", "https://ktla.com/news/x")), null);
  assert.equal(classifyNewsItem(item("Malibu beach reopens after closure", "Beaches closed at Zuma for repairs earlier.", "2026-12-04T10:00:00Z", "https://abc7.com/x")).kind, "reopen");
  // A news closure that never says sewage is not enough.
  assert.equal(classifyNewsItem(item("Storm closes beaches at Zuma - ABC7", "Beaches closed at Zuma.", "2026-12-04T10:00:00Z", "https://abc7.com/x")), null);
});

check("The same article in two feeds: both snippets are read", () => {
  const url = "https://abc7.com/post/sewage-spills/20118699/";
  const a = { ...item("Sewage spills trigger ocean water warnings along SoCal coastline - ABC7", "A beach closure extends from the county line to El Matador State Beach, including Leo Carrillo.", "2026-12-04T20:30:00Z", url) };
  const b = { ...item("Sewage spills trigger ocean water warnings along SoCal coastline - ABC7", "Ocean water warnings due to sewage spills from a creek in Camarillo and near Belmont Pier.", "2026-12-04T20:24:00Z", url) };
  const merged = spills.combineByUrl([a, b]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].published, "2026-12-04T20:24:00Z");
  const r = classifyNewsItem(merged[0]);
  for (const id of ["el-matador", "leo-carrillo", "long-beach"]) assert.ok(r.places.includes(id), id);
});

check("A news recap after the reopening does not close the beach again", () => {
  const spill = classifyNewsItem(item("Sewage spill closes Hermosa Beach Pier area", "", "2026-12-04T10:00:00Z"));
  const reopen = classifyNewsItem(item("Hermosa Beach reopens after sewage spill", "", "2026-12-10T10:00:00Z"));
  const recap = classifyNewsItem(item("Sewage spill closes Hermosa Beach for a week", "", "2026-12-12T10:00:00Z", "https://abc7.com/recap"));
  assert.equal(recap.kind, "spill");
  assert.equal(activeSpills([spill, reopen, recap]).length, 0);
  // An official notice after the reopening is a new closure.
  const official = classifyNewsItem(item("Sewage spill closes Hermosa Beach", "", "2026-12-12T10:00:00Z", "https://www.hermosabeach.gov/new"));
  assert.equal(activeSpills([spill, reopen, official]).length, 1);
  // So is news well after the reopening.
  const later = classifyNewsItem(item("Sewage spill closes Hermosa Beach", "", "2026-12-20T10:00:00Z", "https://ktla.com/new"));
  assert.equal(activeSpills([spill, reopen, later]).length, 1);
  // A recap about a different place is not affected.
  const other = classifyNewsItem(item("Sewage spill closes Zuma Beach", "", "2026-12-12T10:00:00Z", "https://abc7.com/zuma"));
  assert.equal(activeSpills([spill, reopen, other]).length, 1);
});

check("Only city, county and state sites (and ABC7/KTLA) count; other news is ignored", () => {
  const t = "Sewage spill closes Hermosa Beach Pier area";
  for (const url of ["https://mynewsla.com/weather/2026/12/03/long-beach", "https://www.youtube.com/watch?v=1", "https://example.com/x"])
    assert.equal(classifyNewsItem(item(t, "", "2026-12-04T10:00:00Z", url)), null, url);
  for (const url of ["https://www.malibucity.org/CivicAlerts.aspx?AID=2194", "http://publichealth.lacounty.gov/phcommon/x", "https://www.longbeach.gov/press-releases/x", "https://www.waterboards.ca.gov/x", "https://www.ochealthinfo.com/x", "https://www.ventura.org/x", "https://www.hermosabeach.gov/x"])
    assert.ok(classifyNewsItem(item(t, "", "2026-12-04T10:00:00Z", url)), url);
  assert.equal(spills.isOfficialSource("https://notgov.com/x"), false);
  assert.equal(spills.isOfficialSource("https://gov.example.com/x"), false);
});

check("An official beach closure counts even when the text never says 'sewage'", () => {
  const malibuCity = item(
    "BEACHES CLOSED FROM EL MATADOR NORTH TO ENTIRE VENTURA COUNTY DUE ...",
    "... beach or call the beach advisory hotline at 800-525-5662. For Ventura County beach water quality information, visit https://rma.venturacounty.gov ...",
    "2026-12-04T10:31:57Z", "https://www.malibucity.org/CivicAlerts.aspx?AID=2194");
  const r = classifyNewsItem(malibuCity);
  assert.equal(r.kind, "spill");
  assert.ok(r.places.includes("el-matador"));
  assert.equal(spillImpacts(activeSpills([r]), [surfrider])["DPH 002B"].tier, "nearby");
  // Not the water: a road or parking closure on an official site is ignored.
  for (const t of ["Pacific Coast Highway closed near Zuma for repairs", "Hermosa Beach pier parking lot closure this weekend", "Manhattan Beach Strand closed for construction"]) {
    assert.equal(classifyNewsItem(item(t, "", "2026-12-04T10:00:00Z", "https://www.malibucity.org/x")), null, t);
  }
  // A water closure that also mentions the pier still counts.
  assert.ok(classifyNewsItem(item("Ocean water closure at Hermosa Beach", "Avoid water contact within 100 yards of the pier.", "2026-12-04T10:00:00Z", "https://www.hermosabeach.gov/x")));
  // The same closure wording from a news site still does not count.
  assert.equal(classifyNewsItem({ ...malibuCity, url: "https://ktla.com/x" }), null);
  assert.equal(classifyNewsItem({ ...malibuCity, url: "https://hoodline.com/x" }), null);
});

// ── LA County notices (lib/countyNotice.ts), Malibu Dec 2026 ──────────────
// Real notices, saved as text in scripts/fixtures/lacounty-notices/.
const county = load("lib/countyNotice.ts", { "./spills": spills });
const noticeUrl = (id) => `http://publichealth.lacounty.gov/phcommon/public/media/mediapubhpdetail.cfm?prid=${id}`;
const notice = (id) => county.readCountyNotice(noticeUrl(id), readFileSync(`scripts/fixtures/lacounty-notices/prid-${id}.txt`, "utf8"));
const kinds = (reports) => JSON.parse(JSON.stringify(Object.fromEntries(reports.map((r) => [r.kind, [...r.places].sort()]))));
const elMatadorStation = beach("DHS008", 34.0296, -118.842);
const malibuStations = [surfrider, elMatadorStation];
const closuresAfter = (ids) => {
  const impacts = spillImpacts(activeSpills(ids.flatMap(notice)), malibuStations);
  return Object.keys(impacts).filter((code) => impacts[code].tier === "closure").sort();
};

check("A feed excerpt of a partial lift is not read as a new closure (Dec 11)", () => {
  const excerpt = item("Ocean Water Use Warnings for Los Angeles County Beaches",
    "Ocean Water Closure Partially Lifted While Some Closures Remain in Effect; ... El Pescador State Beach to El Matador Beach",
    "2026-12-12T01:31:03Z", noticeUrl(5514));
  assert.equal(classifyNewsItem(excerpt), null);
});

check("\"Closure Partially Lifted\" alone reads as a reopening", () => {
  const r = classifyNewsItem(item("Ocean Water Closure Partially Lifted at El Matador Beach", "Samples met State standards.", "2026-12-12T01:00:00Z"));
  assert.equal(r.kind, "reopen");
  assert.deepEqual([...r.places], ["el-matador"]);
});

check("Whole county notices split into what was lifted and what stays closed", () => {
  assert.deepEqual(kinds(notice(5507)), { spill: ["el-matador", "las-tunas", "malibu", "surfrider"] });
  assert.equal(notice(5507)[0].gallons, "approximately 4.79 million gallons");
  // Dec 7: no closure heading, only "The following locations remain under ...".
  // El Matador ends a lifted range and a closed one, so it stays closed.
  assert.deepEqual(kinds(notice(5511)), { reopen: ["las-tunas", "malibu"], spill: ["county-line", "el-matador", "surfrider"] });
  assert.deepEqual(kinds(notice(5514)), { reopen: ["el-matador", "el-pescador"], spill: ["county-line", "surfrider"] });
  assert.deepEqual(kinds(notice(5515)), { spill: ["county-line", "surfrider"] });
  // Dec 15 lifts "Ventura/LA County Border to Sea Cave at Leo Carrillo" but
  // keeps "Sea Cave at Leo Carrillo ...": Leo Carrillo stays closed.
  assert.deepEqual(kinds(notice(5516)), { reopen: ["county-line", "surfrider"], spill: ["leo-carrillo"] });
  assert.deepEqual(kinds(notice(5517)), { reopen: ["leo-carrillo"] });
  assert.equal(notice(5517)[0].published, "2026-12-16T12:00:00-08:00");
  assert.match(notice(5516)[0].url, /prid=5516#lifted$/);
});

check("The Malibu closures end when the county lifts them", () => {
  assert.deepEqual(closuresAfter([5507]), ["DHS008", "DPH 002B"]);
  assert.deepEqual(closuresAfter([5507, 5511, 5514]), ["DPH 002B"]);
  assert.deepEqual(closuresAfter([5507, 5511, 5514, 5515]), ["DPH 002B"]);
  assert.deepEqual(closuresAfter([5507, 5511, 5514, 5515, 5516]), []);
  assert.deepEqual(closuresAfter([5507, 5511, 5514, 5515, 5516, 5517]), []);
});

check("The county beach page's notice links, newest first", () => {
  const html = `<a href="/phcommon/public/media/mediapubhpdetail.cfm?prid=5516" target="_blank">x</a>
    <a href="/phcommon/public/media/mediapubhpdetail.cfm?prid=5517">y</a><a href="/phcommon/public/media/mediapubhpdetail.cfm?prid=5517">z</a>`;
  assert.deepEqual([...county.countyNoticeLinks(html)], [noticeUrl(5517), noticeUrl(5516)]);
});
