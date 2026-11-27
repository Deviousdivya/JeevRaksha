import { getSession, json } from "@/lib/http";

export async function GET() {
  return json({ session: await getSession() });
}
