// The address of a beach page: /california/beach/<slug>.
//
// The slug is the beach's name ("hermosa-beach"). Several stations can share a
// name (Venice City Beach has seven); those get their station code added
// ("venice-city-beach-smb-3-5") so each page has its own address. The bare
// code slug is also accepted, so a link still opens if a name changes.
//
// Pure, so the server route and the client dashboard build the same slugs.

export const BEACH_PATH = "/california/beach/";

export function slugify(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

type Named = { code: string; name: string };

/** Station code → slug for a roster. */
export function beachSlugs(beaches: readonly Named[]): Map<string, string> {
  const count = new Map<string, number>();
  for (const b of beaches) {
    const s = slugify(b.name);
    count.set(s, (count.get(s) ?? 0) + 1);
  }
  const out = new Map<string, string>();
  for (const b of beaches) {
    const s = slugify(b.name) || slugify(b.code);
    out.set(b.code, (count.get(slugify(b.name)) ?? 0) > 1 ? `${s}-${slugify(b.code)}` : s);
  }
  return out;
}

/** The beach a slug names, by its slug or by its station code's slug. */
export function beachForSlug<T extends Named>(beaches: readonly T[], slug: string): T | undefined {
  const wanted = slugify(slug);
  if (!wanted) return undefined;
  const slugs = beachSlugs(beaches);
  return beaches.find((b) => slugs.get(b.code) === wanted) ?? beaches.find((b) => slugify(b.code) === wanted);
}

export function beachPath(beaches: readonly Named[], code: string): string | null {
  const slug = beachSlugs(beaches).get(code);
  return slug ? `${BEACH_PATH}${slug}` : null;
}
