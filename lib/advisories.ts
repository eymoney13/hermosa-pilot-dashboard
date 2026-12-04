/**
 * Where to read the official beach advisory for each California county the
 * board covers: the local environmental health agency that samples the water
 * and posts warnings, closures and rain advisories. Each link is that agency's
 * own beach water quality page (checked December 2026).
 *
 * A county not listed here falls back to the State Water Board's statewide
 * beach water quality page, which every county program reports into.
 */
export type Advisory = { label: string; href: string };

const BY_COUNTY: Record<string, Advisory> = {
  "Los Angeles": { label: "LA County Public Health", href: "http://publichealth.lacounty.gov/phcommon/public/eh/water_quality/beach_grades.cfm" },
  Orange: { label: "OC Beach Info", href: "https://ocbeachinfo.com/" },
  "San Diego": { label: "San Diego County Beach & Bay Program", href: "https://www.sandiegocounty.gov/deh/lwqd/beachandbay.html" },
  Ventura: { label: "Ventura County Environmental Health", href: "https://rma.venturacounty.gov/ocean-water-quality-sampling-results/" },
  "Santa Barbara": { label: "Santa Barbara County Environmental Health", href: "https://www.countyofsb.org/2263/Ocean-Water-Monitoring-Program" },
  "San Luis Obispo": { label: "SLO County Environmental Health", href: "https://www.slocounty.ca.gov/surfsafeslo.aspx" },
  Monterey: { label: "Monterey County Environmental Health", href: "https://www.countyofmonterey.gov/government/departments-a-h/health/environmental-health/general/public-beaches-water-quality" },
  "Santa Cruz": { label: "Santa Cruz County Environmental Health", href: "https://scceh.org/NewHome/Programs/WaterResources/SurfaceWaterStewardship/WaterQualityMonitoring/BeachWaterBodyAdvisories.aspx" },
  "San Mateo": { label: "San Mateo County Environmental Health", href: "https://www.smchealth.org/beaches" },
  Marin: { label: "Marin County Environmental Health", href: "https://www.marincounty.gov/departments/cda/env-health-svcs/prgm-beach-water-monitoring" },
  Alameda: { label: "Alameda County Environmental Health", href: "https://health.alamedacountyca.gov/program/east-bay-regional-park-district-water-management-program/" },
};

export const STATE_ADVISORY: Advisory = {
  label: "California State Water Board beach water quality",
  href: "https://www.waterboards.ca.gov/water_issues/programs/beaches/beach_water_quality/",
};

/** Accepts "Orange" or "Orange County". */
export function advisoryForCounty(county: string | null | undefined): Advisory {
  const key = (county ?? "").replace(/\s+County$/i, "").trim();
  return BY_COUNTY[key] ?? STATE_ADVISORY;
}
