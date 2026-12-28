const AUTH_COOKIE_NAME = /^sb-.*-auth-token(?:\.\d+)?$/;

export function isProductionRecording(
  env: string | undefined = process.env.VERCEL_ENV,
): boolean {
  return env === "production";
}

export function hasAuthCookie(cookieList: { name: string }[]): boolean {
  return cookieList.some((cookie) => AUTH_COOKIE_NAME.test(cookie.name));
}
