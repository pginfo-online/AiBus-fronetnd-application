import { z } from "zod";

const messages: Record<number, string> = {
  400: "Check the information you entered and try again.",
  401: "Sign in to continue.",
  403: "You don’t have access to this action.",
  404: "This information is no longer available.",
  409: "This trip or booking has changed. Refresh and review the latest details.",
  422: "Check the information you entered and try again.",
  429: "Too many requests. Wait a moment before trying again.",
};

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    public requestId?: string,
    public fields: string[] = [],
    serverMessage?: string,
    public retryAfterSeconds?: number,
  ) {
    super(
      code === "CONFIGURATION_REQUIRED"
        ? "The booking service is currently unavailable."
        : code === "INVALID_RESPONSE"
          ? "The booking service returned an unexpected response."
          : serverMessage && status >= 400 && status < 500
            ? serverMessage
            : (messages[status] ??
              "The booking service couldn’t complete this request."),
    );
  }
  get retryable() {
    return [0, 502, 504].includes(this.status);
  }
  get uncertain() {
    return (
      this.status === 0 ||
      (this.status >= 500 && this.code !== "CONFIGURATION_REQUIRED")
    );
  }
}

let pendingRefresh: Promise<boolean> | undefined;
let lastRefreshedAt = 0;
let sessionActive = false;

export function setClientSessionActive(active: boolean) {
  sessionActive = active;
}

export function resetSessionRefreshState() {
  pendingRefresh = undefined;
  lastRefreshedAt = 0;
  sessionActive = false;
}

const envelope = z.object({
  success: z.boolean(),
  data: z.unknown().optional(),
  error: z
    .object({
      code: z.string(),
      message: z.string().optional(),
      requestId: z.string().optional(),
      fields: z.array(z.string()).optional(),
    })
    .optional(),
});

type Options = {
  query?: Record<string, string | number | undefined>;
  method?: "POST" | "PATCH" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
  session?: boolean;
  key?: string;
};

async function performRefresh(): Promise<boolean> {
  if (Date.now() - lastRefreshedAt < 2500) {
    return true;
  }
  pendingRefresh ??= api("auth/refresh", z.null(), { method: "POST", body: {} })
    .then(() => {
      lastRefreshedAt = Date.now();
      sessionActive = true;
      return true;
    })
    .catch((error: unknown) => {
      if (
        error instanceof ApiError &&
        (error.status === 401 || error.status === 403)
      ) {
        lastRefreshedAt = 0;
        sessionActive = false;
        return false;
      }
      throw error;
    })
    .finally(() => {
      pendingRefresh = undefined;
    });
  return pendingRefresh;
}

/**
 * Coordinates a single refresh across tabs and concurrent requests via Web Locks API
 * so rotating refresh tokens never trigger reuse detection on the backend.
 */
export async function ensureRefreshedSession(
  signal?: AbortSignal,
): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.locks) {
    return navigator.locks.request(
      "aibus-session-refresh",
      { signal },
      performRefresh,
    );
  }
  return performRefresh();
}

export async function api<T>(
  path: string,
  schema: z.ZodType<T>,
  options: Options = {},
): Promise<T> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined && value !== "") query.set(key, String(value));
  }
  const url = `/api/aibus/${path}${query.size ? "?" + query : ""}`;
  const wantsSession = Boolean(options.session || sessionActive);

  const send = async () => {
    const headers: Record<string, string> = {};
    if (options.method) {
      headers["Content-Type"] = "application/json";
    }
    if (options.key) {
      headers["Idempotency-Key"] = options.key;
    }
    if (wantsSession && path !== "auth/refresh") {
      headers["X-AiBus-Session"] = "1";
    }
    try {
      return await fetch(url, {
        method: options.method ?? "GET",
        credentials: "same-origin",
        cache: "no-store",
        signal: options.signal,
        headers: Object.keys(headers).length ? headers : undefined,
        body: options.method ? JSON.stringify(options.body ?? {}) : undefined,
      });
    } catch (error) {
      if (options.signal?.aborted) throw error;
      throw new ApiError(0, "NETWORK_ERROR");
    }
  };

  let response = await send();
  if (response.status === 401 && wantsSession && path !== "auth/refresh") {
    const recover = async () => ((await performRefresh()) ? send() : response);
    response =
      typeof navigator !== "undefined" && navigator.locks
        ? await navigator.locks.request(
            "aibus-session-refresh",
            { signal: options.signal },
            recover,
          )
        : await recover();
  }

  const result = envelope.safeParse(await response.json().catch(() => null));
  if (!response.ok || !result.data?.success) {
    const failure = result.data?.error;
    const retryHeader = response.headers.get("retry-after");
    const retryAfterSeconds =
      retryHeader && /^\d+$/.test(retryHeader)
        ? Number(retryHeader)
        : undefined;
    throw new ApiError(
      response.ok ? 502 : response.status,
      failure?.code ?? "INVALID_RESPONSE",
      failure?.requestId,
      failure?.fields,
      failure?.message,
      retryAfterSeconds,
    );
  }
  const decoded = schema.safeParse(result.data.data);
  if (!decoded.success) throw new ApiError(502, "INVALID_RESPONSE");
  return decoded.data;
}
