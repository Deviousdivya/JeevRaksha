import { cookies } from "next/headers";
import { createToken, SESSION_COOKIE, SESSION_MAX_AGE_S, type StaffSession } from "./session.ts";

export async function startSession(s: StaffSession): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, createToken(s), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_S,
  });
}
