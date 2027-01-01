import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from "jose";
import { z } from "zod";
import { siteConfig } from "@/lib/site-config";

export const GITHUB_ISSUER = "https://token.actions.githubusercontent.com";

const claimsSchema = z.object({
  repository_id: z.string().regex(/^\d+$/),
  repository: z.string(),
  run_id: z.string().regex(/^\d+$/),
  ref: z.string(),
  event_name: z.string(),
});
export type WorkflowClaims = z.infer<typeof claimsSchema>;

/** GitHub's public keys. jose fetches them when first needed and caches them. */
export const githubKeys: JWTVerifyGetKey = createRemoteJWKSet(
  new URL(`${GITHUB_ISSUER}/.well-known/jwks`),
);

/** Returns the claims of a valid GitHub Actions token, or null if it is not valid. */
export async function verifyWorkflowToken(
  token: string,
  keys: JWTVerifyGetKey,
): Promise<WorkflowClaims | null> {
  try {
    const { payload } = await jwtVerify(token, keys, {
      issuer: GITHUB_ISSUER,
      audience: siteConfig.url,
      algorithms: ["RS256"],
      requiredClaims: ["exp", "iat"],
      maxTokenAge: "15m",
      clockTolerance: 5,
    });
    return claimsSchema.safeParse(payload).data ?? null;
  } catch (error) {
    // Failing to reach GitHub is our problem, not a bad token, so let it surface.
    if (error instanceof errors.JOSEError && !(error instanceof errors.JWKSTimeout)) return null;
    throw error;
  }
}
