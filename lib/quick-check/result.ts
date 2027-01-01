import { z } from "zod";

export const quickCheckResultSchema = z.object({
  /** Where the page was found, after redirects, without its query. */
  address: z.string(),
  status: z.number(),
  responseMs: z.number(),
  redirects: z.number(),
  isHttps: z.boolean(),
  /** Null when the address did not return a readable HTML page. */
  page: z
    .object({
      hasTitle: z.boolean(),
      hasLanguage: z.boolean(),
      fieldsWithoutLabel: z.number(),
      imagesWithoutText: z.number(),
      buttonsWithoutName: z.number(),
      isCutShort: z.boolean(),
    })
    .nullable(),
  links: z.object({
    found: z.number(),
    checked: z.number(),
    broken: z.array(z.object({ path: z.string(), status: z.number() })),
  }),
});
export type QuickCheckResult = z.infer<typeof quickCheckResultSchema>;
