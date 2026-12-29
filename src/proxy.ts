import { NextResponse, type NextRequest } from "next/server";
/** Tells pages which address was asked for, so signing in can return there. */
export function proxy(req: NextRequest) { const h = new Headers(req.headers); h.set("x-path", req.nextUrl.pathname + req.nextUrl.search); return NextResponse.next({ request: { headers: h } }); }
export const config = { matcher: ["/home", "/workflows", "/assets", "/settings", "/tools/:path*", "/w/:path*"] };
