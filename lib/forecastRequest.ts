/** Validates a "Request a forecast at this beach" submission. Pure: no I/O. */
export function parseForecastRequest(value: unknown): { email: string; stationCode: string } | null {
  if (!value || typeof value !== "object") return null;
  const data = value as Record<string, unknown>;
  if (typeof data.email !== "string" || typeof data.stationCode !== "string") return null;
  const email = data.email.trim().toLowerCase();
  const stationCode = data.stationCode.trim();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  if (stationCode.length < 1 || stationCode.length > 64) return null;
  return { email, stationCode };
}
