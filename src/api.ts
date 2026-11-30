import type { RemoteContext } from "./contract";

// The one door to the dashboard's own server: a 401, 403 or outage reaches amh as the matching failure,
// and callers only ever see a plain Error (with the status), never the server's text.
export async function request(context: Pick<RemoteContext, "signal" | "failure">, url: string, init: RequestInit = {}) {
  let status = 0; // callers can tell a conflict (409) from an outage
  const fail = (reason: Parameters<RemoteContext["failure"]>[0] | null) => {
    if (reason && !context.signal.aborted) context.failure(reason);
    return Object.assign(new Error("Request failed"), { status });
  };
  let res: Response;
  try { res = await fetch(url, { ...init, signal: context.signal }); } catch { throw fail("unavailable"); }
  if (res.ok) return res;
  status = res.status;
  throw fail(res.status === 401 ? "session-expired" : res.status === 403 ? "denied" : res.status >= 500 ? "unavailable" : null);
}
