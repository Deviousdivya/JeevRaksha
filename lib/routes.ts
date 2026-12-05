import type { Role } from "./types.ts";

/** Where each signed-in role lands in the console. */
export const HOME: Record<Exclude<Role, "citizen">, string> = { ngo: "/ngo", vet: "/vet", volunteer: "/volunteer", admin: "/admin" };
