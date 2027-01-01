import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth/minimal";
import { nextCookies } from "better-auth/next-js";
import { getDb } from "@/lib/db/client";
import { accounts, sessions, users, verifications } from "@/lib/db/schema";
import { siteConfig } from "@/lib/site-config";

const noTokens = {
  accessToken: null,
  refreshToken: null,
  idToken: null,
  accessTokenExpiresAt: null,
  refreshTokenExpiresAt: null,
};

function createAuth(secret: string, clientId: string, clientSecret: string) {
  return betterAuth({
    appName: siteConfig.name,
    baseURL: process.env.BETTER_AUTH_URL ?? siteConfig.url,
    secret,
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema: { user: users, session: sessions, account: accounts, verification: verifications },
    }),
    socialProviders: { github: { clientId, clientSecret } },
    // Login only proves who someone is, so their GitHub tokens are never kept.
    databaseHooks: {
      account: {
        create: { before: async (account) => ({ data: { ...account, ...noTokens } }) },
        update: { before: async (account) => ({ data: { ...account, ...noTokens } }) },
      },
      session: {
        create: { before: async (session) => ({ data: { ...session, ipAddress: null, userAgent: null } }) },
      },
    },
    telemetry: { enabled: false },
    plugins: [nextCookies()],
  });
}

let auth: ReturnType<typeof createAuth> | undefined;

/** Null until the login settings exist. Everything else on the site works without them. */
export function getAuth() {
  const { BETTER_AUTH_SECRET: secret, GITHUB_CLIENT_ID: id, GITHUB_CLIENT_SECRET: clientSecret } = process.env;
  if (!secret || !id || !clientSecret) return null;
  auth ??= createAuth(secret, id, clientSecret);
  return auth;
}
