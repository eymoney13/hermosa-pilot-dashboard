import { apiError, beachDetail, NO_STORE } from "@/lib/mobileApi";

/**
 * GET /api/v1/beaches/<slug>: one beach in full (as far as the reader's plan
 * allows), with its nearest beaches north and south. The slug is the one
 * /california/beach/<slug> uses; a station code also works.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const found = await beachDetail((await params).slug);
    return found ? Response.json(found, { headers: NO_STORE }) : apiError(404, "Beach not found");
  } catch (err) {
    console.error("[api/v1/beaches/slug]", err);
    return apiError(500, "Could not load beach");
  }
}
