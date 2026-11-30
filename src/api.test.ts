import { afterEach, expect, test, vi } from "vitest";
import { request } from "./api";

afterEach(() => vi.unstubAllGlobals());
const run = async (reply: () => Promise<Response>, abort = false) => {
  vi.stubGlobal("fetch", vi.fn(reply));
  const ac = new AbortController(), failure = vi.fn();
  if (abort) ac.abort();
  const err = await request({ signal: ac.signal, failure }, "/x").then(() => null, (e: Error) => e);
  return { failure, err };
};

test("401, 403 and outages reach amh as the right failure", async () => {
  for (const [status, reason] of [[401, "session-expired"], [403, "denied"], [503, "unavailable"]] as const) {
    const { failure, err } = await run(async () => new Response("secret detail", { status }));
    expect(failure).toHaveBeenCalledExactlyOnceWith(reason);
    expect(err?.message).toBe("Request failed");
  }
  const net = await run(async () => { throw new TypeError("offline"); });
  expect(net.failure).toHaveBeenCalledExactlyOnceWith("unavailable");
});

test("a 404, an ok reply and a closed app do not report a failure", async () => {
  expect((await run(async () => new Response("", { status: 404 }))).failure).not.toHaveBeenCalled();
  const ok = await run(async () => new Response("{}"));
  expect(ok.err).toBeNull();
  expect(ok.failure).not.toHaveBeenCalled();
  expect((await run(async () => { throw new DOMException("aborted", "AbortError"); }, true)).failure).not.toHaveBeenCalled();
});
