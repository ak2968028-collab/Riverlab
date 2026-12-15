import { NextResponse, type NextRequest } from "next/server";
import tunnel from "../../../../tunnel.json";

const GEOSERVER_URL = (process.env.GEOSERVER_URL || tunnel.GEOSERVER_URL || "http://127.0.0.1:8081").replace(/\/+$/, "");

const STRIP_HEADERS = new Set([
  "connection",
  "keep-alive",
  "transfer-encoding",
  "content-encoding",
  "content-length",
]);

async function proxy(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  const targetUrl = `${GEOSERVER_URL}/geoserver/${path.join("/")}${req.nextUrl.search}`;

  try {
    const upstream = await fetch(targetUrl, { method: req.method, cache: "no-store" });
    const outHeaders = new Headers();
    upstream.headers.forEach((value, key) => {
      if (!STRIP_HEADERS.has(key.toLowerCase())) {
        outHeaders.set(key, value);
      }
    });
    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: outHeaders,
    });
  } catch {
    return NextResponse.json({ detail: "GeoServer is unreachable." }, { status: 502 });
  }
}

export const GET = proxy;
export const POST = proxy;
