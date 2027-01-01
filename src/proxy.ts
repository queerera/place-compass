import { createHmac, timingSafeEqual } from "node:crypto";
import { checkRateLimit } from "@vercel/firewall";
import { NextResponse, type NextRequest } from "next/server";
import { lockScreen } from "@/lib/lockScreen";

const COOKIE = "place-compass-key";
const DAYS_30 = 60 * 60 * 24 * 30;
/** What the lock screen itself needs, and the icons and picture that phones and shared links show. */
const OPEN = /^\/(icon\.svg|favicon\.ico|apple-icon\.png|opengraph-image\.png|manifest\.webmanifest|icons\/[\w-]+\.png|lock\/[\w-]+\.(mp4|png|woff2))$/;

/** What the browser keeps instead of the password. A new password makes old ones useless. */
const keyFor = (password: string) => createHmac("sha256", password).update("place-compass lock screen").digest("hex");
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * Counts a try, and says if there were too many from one internet connection.
 * Vercel's firewall does the counting: 20 tries in 10 minutes, set in its rule
 * "Lock screen password tries". If it can't answer, people can still get in.
 */
async function tooManyTries(request: NextRequest) {
  if (!process.env.VERCEL) return false;
  try {
    const { rateLimited, error } = await checkRateLimit("lock-screen-password", { request, timeout: 2000 });
    if (error) console.error(`Password tries: ${error}`);
    return rateLimited;
  } catch (error) {
    console.error("Password tries were not counted", error);
    return false;
  }
}

/** Runs before every page and file, so nothing is served until the password is right. */
export async function proxy(request: NextRequest) {
  const password = process.env.APP_PASSWORD;
  if (!password && !process.env.VERCEL) return NextResponse.next();
  if (OPEN.test(request.nextUrl.pathname)) return NextResponse.next();

  const key = password ? keyFor(password) : null;
  const sentForm = request.method === "POST" && !!request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded");
  const cookie = request.cookies.get(COOKIE)?.value ?? "";
  if (key && /^[0-9a-f]{64}$/.test(cookie) && same(cookie, key)) {
    // The password was sent again, from another tab for example.
    return sentForm ? NextResponse.redirect(request.nextUrl, 303) : NextResponse.next();
  }

  let wrong = false;
  if (sentForm) {
    // Before the password is checked, so a right guess doesn't get through either.
    if (await tooManyTries(request)) {
      return new NextResponse(lockScreen("tooMany"), {
        status: 429,
        headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Retry-After": "600" },
      });
    }
    const typed = String((await request.formData()).get("password") ?? "").trim();
    if (key && same(keyFor(typed), key)) {
      const response = NextResponse.redirect(request.nextUrl, 303);
      response.headers.set("Cache-Control", "no-store");
      response.cookies.set(COOKIE, key, { httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:", maxAge: DAYS_30, path: "/" });
      return response;
    }
    wrong = true;
  }
  // Apps that preview a shared link ignore pages that answer 401, so a page address answers 200.
  // It is still only the lock screen. Files keep answering 401.
  const isPage = ["GET", "HEAD"].includes(request.method) && !/^\/(_next|api)\/|\.\w+$/.test(request.nextUrl.pathname);
  return new NextResponse(lockScreen(wrong ? "wrong" : undefined), {
    status: isPage ? 200 : 401,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}
