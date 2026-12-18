export async function api<T>(
  url: string,
  method = "GET",
  data?: unknown,
): Promise<T> {
  const r = await fetch("/api" + url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (r.status === 401 && !url.startsWith("/auth/")) window.location.reload();
  if (!r.ok) {
    const reason = (await r.json().catch(() => ({}))).detail;
    throw Error(
      typeof reason === "string"
        ? reason
        : "Could not process your request. Check the fields and try again.",
    );
  }
  return r.json();
}
export const event = (transcript: string) => ({
  transcript,
  id: crypto.randomUUID(),
});
