import { NextResponse } from "next/server";
import { devOnly } from "../store";

export async function GET() {
  if (!devOnly()) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ outage: false, drill: true });
}
