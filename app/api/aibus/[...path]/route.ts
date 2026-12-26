import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { backendUrl, operation } from "@/src/api/operations";

const tokensSchema = z.object({
  accessToken: z.string().min(1).max(3800),
  refreshToken: z.string().min(1).max(3800),
  expiresIn: z.number().int().positive().max(86400),
});

const optionalBackendAuth =
  /^(holds|bookings(?:\/checkout-session)?|bookings\/[a-f0-9-]{36}(?:\/status)?|payments\/(?:options|intent|verify|resume|qr(?:\/static)?)|tickets\/booking\/[a-f0-9-]{36}(?:\/(?:pdf|resend))?|cancellations\/[a-f0-9-]{36}(?:\/check)?)$/i;

const authTokenRoutes = new Set([
  "auth/otp/verify",
  "auth/login",
  "auth/register",
  "auth/refresh",
]);

const verifiedProfile = z.object({
  success: z.literal(true),
  data: z.object({ id: z.uuid(), status: z.string(), role: z.string() }),
});

const issueSchema = z.object({ field: z.string().regex(/^[\w.]{1,120}$/) });

const upstreamError = z.object({
  code: z
    .string()
    .regex(/^[A-Z0-9_]{1,80}$/)
    .optional(),
  message: z.string().max(240).optional(),
  details: z.object({ details: z.array(issueSchema).max(30) }).optional(),
});

const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};

const secure = process.env.NODE_ENV === "production";
const accessCookie = secure ? "__Host-aibus-access" : "aibus-access";
const refreshCookie = secure ? "__Host-aibus-refresh" : "aibus-refresh";
const cookieOptions = {
  httpOnly: true,
  secure,
  sameSite: "lax",
  path: "/",
} as const;

function failure(
  status: number,
  code: string,
  requestId: string,
  fields?: string[],
  retryAfter?: string,
  message?: string,
) {
  return NextResponse.json(
    {
      success: false,
      error: {
        code,
        requestId,
        fields,
        ...(message && status >= 400 && status < 500 ? { message } : {}),
      },
    },
    {
      status,
      headers: {
        ...headers,
        ...(retryAfter ? { "Retry-After": retryAfter } : {}),
      },
    },
  );
}

function isAllowedOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  let parsedOrigin: string;
  try {
    parsedOrigin = new URL(origin).origin;
  } catch {
    return false;
  }

  const configured = process.env.AIBUS_WEB_ORIGIN;
  if (configured) {
    const allowed = configured
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean)
      .flatMap((item) => {
        try {
          return [new URL(item).origin];
        } catch {
          return [];
        }
      });
    return allowed.includes(parsedOrigin);
  }

  const expected = new Set<string>([req.nextUrl.origin]);
  const host =
    req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    req.headers.get("host")?.split(",")[0]?.trim();
  if (host) {
    const forwardedProto = req.headers
      .get("x-forwarded-proto")
      ?.split(",")[0]
      ?.trim();
    const proto =
      forwardedProto === "https" || forwardedProto === "http"
        ? forwardedProto
        : req.nextUrl.protocol.replace(":", "");
    try {
      expected.add(new URL(`${proto}://${host}`).origin);
    } catch {
      // Ignore malformed host header; req.nextUrl.origin remains checked.
    }
  }
  return expected.has(parsedOrigin);
}

async function handle(
  req: NextRequest,
  ctx: RouteContext<"/api/aibus/[...path]">,
) {
  const requestId = crypto.randomUUID();
  const path = (await ctx.params).path.join("/");
  const scope = operation(req.method, path);
  if (!scope) return failure(404, "NOT_FOUND", requestId);

  if (
    req.method !== "GET" &&
    (!isAllowedOrigin(req) ||
      !req.headers.get("content-type")?.startsWith("application/json"))
  ) {
    return failure(403, "ORIGIN_DENIED", requestId);
  }

  const token = req.cookies.get(accessCookie)?.value;
  const refreshToken = req.cookies.get(refreshCookie)?.value;
  const refresh = path === "auth/refresh";
  const logout = path === "auth/logout";
  const expectsSession = req.headers.get("x-aibus-session") === "1";

  if (
    (scope === "private" && !token) ||
    (scope === "optional" &&
      expectsSession &&
      !token &&
      Boolean(refreshToken)) ||
    (refresh && !refreshToken)
  ) {
    return failure(401, "SESSION_REQUIRED", requestId);
  }

  let base: string;
  try {
    base = backendUrl(process.env.AIBUS_API_URL);
  } catch {
    return failure(503, "CONFIGURATION_REQUIRED", requestId);
  }

  const isEvents = /^bookings\/[a-f0-9-]{36}\/events$/i.test(path);
  const upstreamHeaders = new Headers({
    "X-Request-ID": requestId,
    Accept: path.endsWith("/pdf")
      ? "application/pdf"
      : isEvents
        ? "text/event-stream"
        : "application/json",
  });
  const forwardedFor = req.headers.get("x-forwarded-for");
  if (forwardedFor) {
    upstreamHeaders.set("X-Forwarded-For", forwardedFor);
  } else {
    const realIp = req.headers.get("x-real-ip");
    if (realIp) upstreamHeaders.set("X-Forwarded-For", realIp);
  }

  if ((scope === "private" || scope === "optional") && token) {
    upstreamHeaders.set("Authorization", `Bearer ${token}`);
  }
  if (req.method !== "GET") {
    upstreamHeaders.set("Content-Type", "application/json");
  }
  const key = req.headers.get("Idempotency-Key");
  if (key && z.uuid().safeParse(key).success) {
    upstreamHeaders.set("Idempotency-Key", key);
  }

  let body: string | undefined;
  if (refresh || logout) {
    body = JSON.stringify({ refreshToken });
  } else if (req.method !== "GET") {
    if (Number(req.headers.get("content-length")) > 32768) {
      return failure(413, "PAYLOAD_TOO_LARGE", requestId);
    }
    const reader = req.body?.getReader();
    const decoder = new TextDecoder();
    body = "";
    let size = 0;
    try {
      while (reader) {
        const chunk = await reader.read();
        if (chunk.done) break;
        size += chunk.value.byteLength;
        if (size > 32768) {
          await reader.cancel();
          return failure(413, "PAYLOAD_TOO_LARGE", requestId);
        }
        body += decoder.decode(chunk.value, { stream: true });
      }
      body += decoder.decode();
    } catch {
      return failure(400, "INVALID_JSON", requestId);
    }
  }

  try {
    const signal = AbortSignal.any([
      req.signal,
      AbortSignal.timeout(isEvents ? 5 * 60_000 : 25_000),
    ]);

    if (optionalBackendAuth.test(path) && (scope === "private" || token)) {
      const authentication = await fetch(base + "/users/profile", {
        headers: {
          Accept: "application/json",
          Authorization: "Bearer " + token,
          "X-Request-ID": requestId,
        },
        cache: "no-store",
        redirect: "error",
        signal,
      });
      if (!authentication.ok) {
        const status = authentication.status;
        return failure(
          status,
          status === 401 ? "SESSION_REQUIRED" : "PROFILE_UNAVAILABLE",
          requestId,
        );
      }
      const account = verifiedProfile.safeParse(
        await authentication.json().catch(() => null),
      );
      if (!account.success) return failure(502, "INVALID_RESPONSE", requestId);
      if (account.data.data.status !== "ACTIVE") {
        return failure(403, "ACCOUNT_INACTIVE", requestId);
      }
      if (
        (path === "holds" || path === "bookings/checkout-session") &&
        account.data.data.role !== "CUSTOMER"
      ) {
        return failure(403, "CUSTOMER_ACCOUNT_REQUIRED", requestId);
      }
    }

    const upstream = await fetch(`${base}/${path}${req.nextUrl.search}`, {
      body,
      method: req.method,
      headers: upstreamHeaders,
      cache: "no-store",
      redirect: "error",
      signal,
    });

    if (upstream.ok && isEvents) {
      if (
        !upstream.headers.get("content-type")?.startsWith("text/event-stream")
      ) {
        return failure(502, "INVALID_RESPONSE", requestId);
      }
      return new NextResponse(upstream.body, {
        headers: {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
          "X-Accel-Buffering": "no",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    if (upstream.ok && path.endsWith("/pdf")) {
      if (
        !upstream.headers.get("content-type")?.startsWith("application/pdf")
      ) {
        return failure(502, "INVALID_RESPONSE", requestId);
      }
      return new NextResponse(upstream.body, {
        headers: {
          ...headers,
          "Content-Type": "application/pdf",
          "Content-Disposition": 'attachment; filename="aibus-ticket.pdf"',
        },
      });
    }

    const envelope = z
      .object({
        success: z.boolean(),
        data: z.unknown().optional(),
        meta: z.unknown().optional(),
        error: z.unknown().optional(),
      })
      .safeParse(await upstream.json().catch(() => null));

    if (!upstream.ok) {
      if (upstream.status >= 500) {
        console.warn(
          JSON.stringify({
            event: "backend_error",
            requestId,
            method: req.method,
            status: upstream.status,
          }),
        );
      }
      const detail = upstreamError.safeParse(envelope.data?.error).data;
      const retryAfter = upstream.headers.get("retry-after");
      const result = failure(
        upstream.status,
        detail?.code ?? "UPSTREAM_ERROR",
        requestId,
        detail?.details?.details.map(({ field }) => field),
        retryAfter && /^(\d{1,9}|[\w,: ]{1,50})$/.test(retryAfter)
          ? retryAfter
          : undefined,
        detail?.message,
      );
      if (refresh && (upstream.status === 401 || upstream.status === 403)) {
        clearCookies(result);
      }
      return result;
    }

    if (!envelope.success || !envelope.data.success) {
      return failure(502, "INVALID_RESPONSE", requestId);
    }

    if (authTokenRoutes.has(path)) {
      const data = refresh
        ? envelope.data.data
        : z.object({ tokens: z.unknown() }).safeParse(envelope.data.data).data
            ?.tokens;
      const tokens = tokensSchema.safeParse(data);
      if (!tokens.success) {
        return failure(502, "INVALID_SESSION_RESPONSE", requestId);
      }
      const response = NextResponse.json(
        { success: true, data: null },
        { headers },
      );
      response.cookies.set(accessCookie, tokens.data.accessToken, {
        ...cookieOptions,
        maxAge: tokens.data.expiresIn,
      });
      response.cookies.set(refreshCookie, tokens.data.refreshToken, {
        ...cookieOptions,
        maxAge: 7 * 86400,
      });
      return response;
    }

    if (logout) {
      const response = NextResponse.json(
        { success: true, data: null },
        { headers },
      );
      clearCookies(response);
      return response;
    }

    return NextResponse.json(
      { success: true, data: envelope.data.data, meta: envelope.data.meta },
      { status: upstream.status, headers },
    );
  } catch {
    if (req.signal.aborted) return failure(499, "REQUEST_CANCELLED", requestId);
    console.warn(
      JSON.stringify({
        event: "backend_unavailable",
        requestId,
        method: req.method,
      }),
    );
    return failure(504, "UPSTREAM_UNAVAILABLE", requestId);
  }
}

function clearCookies(response: NextResponse) {
  for (const name of [accessCookie, refreshCookie]) {
    response.cookies.set(name, "", { ...cookieOptions, maxAge: 0 });
  }
}

export const GET = handle;
export const POST = handle;
export const PATCH = handle;
export const DELETE = handle;
