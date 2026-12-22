import { apiError, me, NO_STORE } from "@/lib/mobileApi";

/** GET /api/v1/me: whether the reader is signed in, and on which plan. */
export async function GET() {
  try {
    return Response.json(await me(), { headers: NO_STORE });
  } catch (err) {
    console.error("[api/v1/me]", err);
    return apiError(500, "Could not load account");
  }
}
