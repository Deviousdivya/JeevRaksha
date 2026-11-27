import { NextResponse } from "next/server";
import { triage } from "@/lib/triage";
import type { IncidentType } from "@/lib/types";

const TYPES: IncidentType[] = ["injured", "trapped", "sick", "attacked", "abandoned", "other"];

export async function POST(req: Request) {
  let body: { type?: string; species?: string; description?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const type = body.type as IncidentType;
  if (!TYPES.includes(type)) return NextResponse.json({ error: "Invalid incident type" }, { status: 400 });
  const species = String(body.species ?? "other").slice(0, 40);
  const description = String(body.description ?? "").slice(0, 2000);
  return NextResponse.json(triage({ type, species, description }));
}
