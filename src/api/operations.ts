const id = "[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}";
const read = new RegExp(
  `^(users/(profile|passengers|wallet)|bookings/(my-bookings|${id}(?:/events)?)|tickets/booking/${id}/pdf|cancellations/${id}/check|support/tickets(?:/${id})?)$`,
);
const write = new RegExp(
  `^(holds|bookings/checkout-session|payments/(?:verify|resume)|users/(?:passengers|wallet/topup/(?:intent|verify))|cancellations/${id}|support/tickets/${id}/reply)$`,
);
const patch = new RegExp(`^users/(profile|passengers/${id})$`);
const del = new RegExp(`^users/passengers/${id}$`);
const optionalWrite = new RegExp(
  `^(coupons/validate|bookings/lookup|support/tickets|tickets/booking/${id}/resend)$`,
);

export function operation(method: string, path: string) {
  if (
    method === "GET" &&
    /^(cities|offers|search|buses\/[1-9]\d*\/chart)$/.test(path)
  )
    return "public";
  if (
    method === "POST" &&
    /^(auth\/(otp\/(send|verify)|refresh|logout))$/.test(path)
  )
    return "session";
  if (method === "POST" && optionalWrite.test(path)) return "optional";
  if (
    (method === "GET" && read.test(path)) ||
    (method === "POST" && write.test(path)) ||
    (method === "PATCH" && patch.test(path)) ||
    (method === "DELETE" && del.test(path))
  )
    return "private";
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
