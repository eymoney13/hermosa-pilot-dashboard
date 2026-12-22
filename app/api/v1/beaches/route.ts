import { apiError, beachList, NO_STORE } from "@/lib/mobileApi";

/** GET /api/v1/beaches: every California beach, today's reading only. */
export async function GET() {
  try {
    return Response.json(await beachList(), { headers: NO_STORE });
  } catch (err) {
    console.error("[api/v1/beaches]", err);
    return apiError(500, "Could not load beaches");
  }
}
