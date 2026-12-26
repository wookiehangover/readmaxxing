import { z } from "zod";

export const photoReadingSchema = z.object({
  kind: z.enum(["book_page", "handwritten_notes", "unreadable"]),
  printedPage: z.number().int().positive().max(99_999).nullable(),
  pageText: z.string().max(20_000),
  passages: z
    .array(
      z.object({
        quote: z.string().max(4_000),
        before: z.string().max(400),
        note: z.string().max(4_000).nullable(),
      }),
    )
    .max(60),
  notes: z.string().max(20_000),
});

export type PhotoReading = z.infer<typeof photoReadingSchema>;
