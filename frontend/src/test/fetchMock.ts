import { vi } from "vitest";

export interface MockRequest {
  method: string;
  path: string;
  query: URLSearchParams;
  body: unknown;
}

export interface MockResponse {
  status?: number;
  body?: unknown;
}

type Handler = (req: MockRequest) => MockResponse | Promise<MockResponse>;

/**
 * Stub global fetch with a route table keyed by "METHOD /path" (no query string).
 * A non-function value is returned as a 200 JSON body. Returns the call log.
 */
export function mockApi(routes: Record<string, Handler | object>) {
  const calls: MockRequest[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = (init?.method ?? "GET").toUpperCase();
    const req: MockRequest = {
      method,
      path: url.pathname,
      query: url.searchParams,
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
    };
    calls.push(req);
    const route = routes[`${method} ${url.pathname}`];
    let res: MockResponse;
    if (route === undefined) res = { status: 404, body: { detail: `No mock for ${method} ${url.pathname}` } };
    else if (typeof route === "function") res = await (route as Handler)(req);
    else res = { body: route };
    const status = res.status ?? 200;
    return new Response(status === 204 ? null : JSON.stringify(res.body ?? null), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  });
  vi.stubGlobal("fetch", fetchMock);
  return {
    calls,
    /** Calls other than GETs: the writes the UI made. */
    writes: () => calls.filter((c) => c.method !== "GET"),
  };
}

export function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}
