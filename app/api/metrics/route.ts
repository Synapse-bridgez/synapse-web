import { NextResponse } from "next/server";
import { render } from "@/lib/telemetry/metrics";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  const body = render();

  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; version=0.0.4",
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  });
}