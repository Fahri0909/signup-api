/**
 * CORS Middleware
 *
 * Shopify temasından (farklı domain) API'ye istek atabilmek için gerekli.
 *
 * - OPTIONS preflight isteklerini handle eder
 * - Access-Control-Allow-Origin header'ı ekler
 * - Sadece /api/ rotalarına uygulanır
 *
 * PRODUCTION: ALLOWED_ORIGINS env variable'ından izin verilen domainleri al.
 */

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export function middleware(req: NextRequest) {
  const allowedOrigins = process.env.ALLOWED_ORIGINS?.split(",") || ["*"];
  const origin = req.headers.get("origin") || "";

  const isAllowed =
    allowedOrigins.includes("*") || allowedOrigins.includes(origin);
  const corsOrigin = isAllowed ? origin || "*" : "";

  // OPTIONS preflight
  if (req.method === "OPTIONS") {
    return new NextResponse(null, {
      status: 200,
      headers: {
        "Access-Control-Allow-Origin": corsOrigin,
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Max-Age": "86400",
      },
    });
  }

  const res = NextResponse.next();
  if (corsOrigin) {
    res.headers.set("Access-Control-Allow-Origin", corsOrigin);
    res.headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.headers.set("Access-Control-Allow-Headers", "Content-Type");
  }
  return res;
}

export const config = {
  matcher: "/api/:path*",
};
