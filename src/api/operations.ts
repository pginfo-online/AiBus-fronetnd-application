const id = "[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}";

const publicGet = new RegExp(
  `^(cities|offers(?:/[^/]+)?|coupons(?:/[^/]+)?|search(?:/bus)?|buses/[1-9]\\d*/chart)$`,
);

const sessionPost = new RegExp(
  `^(auth/(?:otp/(?:send|verify)|login|register|refresh|logout))$`,
);

const privateGet = new RegExp(
  `^(users/(?:profile|passengers|wallet)|holds/${id}(?:/status)?|bookings/(?:my-bookings|${id}(?:/(?:events|status))?)|tickets/booking/${id}|cancellations/${id}/check|support/tickets(?:/${id})?)$`,
);

const optionalGet = new RegExp(
  `^(payments/(?:options|qr/static)|tickets/booking/${id}/pdf)$`,
);

const privatePost = new RegExp(
  `^(holds|bookings(?:/checkout-session)?|payments/(?:intent|verify|resume|qr)|users/(?:passengers|wallet/topup/(?:intent|verify))|cancellations/(?:${id}|bulk(?:/check)?)|support/tickets/${id}/reply)$`,
);

const privatePatch = new RegExp(`^users/(?:profile|passengers/${id})$`);
const privateDelete = new RegExp(`^users/passengers/${id}$`);

const optionalPost = new RegExp(
  `^(coupons/validate|bookings/lookup|support/tickets|tickets/booking/${id}/resend)$`,
);

export type OperationScope = "public" | "session" | "optional" | "private";

export function operation(method: string, path: string): OperationScope | null {
  if (path.includes("..")) return null;
  if (method === "GET" && publicGet.test(path)) return "public";
  if (method === "GET" && optionalGet.test(path)) return "optional";
  if (method === "POST" && sessionPost.test(path)) return "session";
  if (method === "POST" && optionalPost.test(path)) return "optional";
  if (
    (method === "GET" && privateGet.test(path)) ||
    (method === "POST" && privatePost.test(path)) ||
    (method === "PATCH" && privatePatch.test(path)) ||
    (method === "DELETE" && privateDelete.test(path))
  ) {
    return "private";
  }
  return null;
}

export function backendUrl(value: string | undefined) {
  if (!value)
    throw new Error("Set AIBUS_API_URL to the backend API v1 base URL");
  const url = new URL(value);
  const local = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  if (
    (url.protocol !== "https:" && !(local && url.protocol === "http:")) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !/\/api\/v1\/?$/.test(url.pathname)
  ) {
    throw new Error(
      "AIBUS_API_URL must end in /api/v1 and use HTTPS outside loopback",
    );
  }
  return url.href.replace(/\/$/, "");
}
