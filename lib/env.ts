import { z } from "zod";

const databaseUrl = z
  .string({ error: "is not set" })
  .regex(/^postgres(ql)?:\/\//, "must start with postgresql://");

/** Reads a connection string. Errors name the variable but never print its value. */
export function readDatabaseUrl(name: "DATABASE_URL" | "DATABASE_URL_UNPOOLED"): string {
  const result = databaseUrl.safeParse(process.env[name]);
  if (!result.success) {
    throw new Error(`${name} ${result.error.issues[0]?.message ?? "is invalid"}. See .env.example.`);
  }
  return result.data;
}
