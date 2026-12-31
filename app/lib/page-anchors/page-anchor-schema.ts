import { z } from "zod";
import type { PageAnchor } from "~/lib/page-anchors/page-anchor-types";

const optional = <T extends z.ZodType>(schema: T) =>
  schema.nullish().transform((value) => value ?? undefined);

const pageAnchorSchema = z.object({
  id: z.uuid(),
  bookId: z.string().min(1).max(200),
  kind: z.enum(["matched_photo", "photo", "calibration"]),
  target: z.string().min(1).max(4_000),
  position: z.number().finite().nonnegative(),
  printedPage: optional(z.number().int().positive().max(99_999)),
  text: optional(z.string().max(50_000)),
  createdAt: z.number().finite(),
  updatedAt: z.number().finite(),
  deletedAt: optional(z.number().finite()),
});

export function parsePageAnchor(value: unknown): PageAnchor | null {
  const parsed = pageAnchorSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
