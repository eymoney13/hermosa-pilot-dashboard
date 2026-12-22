import Constants from 'expo-constants';

/**
 * Where the API lives. EXPO_PUBLIC_API_URL overrides it for local work (the
 * web dev server, e.g. http://localhost:3000 from the simulator); otherwise
 * it is the production site from app.json `extra.apiUrl`.
 */
export const API_URL: string =
  process.env.EXPO_PUBLIC_API_URL ??
  (Constants.expoConfig?.extra?.apiUrl as string | undefined) ??
  'https://dashboard.projectneptune.co';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * GET a /api/v1 path. `token` is the Clerk session token, when signed in; the
 * server reads it as a Bearer token and answers for that account.
 */
export async function apiGet<T>(path: string, token: string | null, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`${API_URL}/api/v1${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    signal,
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(response.status, (body as { error?: string } | null)?.error ?? `Request failed (${response.status})`);
  }
  return body as T;
}
