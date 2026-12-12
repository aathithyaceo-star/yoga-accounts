import { NextResponse, type NextRequest } from "next/server";

/** Quick check only: sends people without a session cookie to the login page. Pages still verify the session. */
export function proxy(req: NextRequest) {
  if (!req.cookies.has("yoga_session")) return NextResponse.redirect(new URL("/login", req.url));
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!login|api|_next|sw.js|manifest.webmanifest|icon-|apple-touch-icon|favicon).*)"],
};
