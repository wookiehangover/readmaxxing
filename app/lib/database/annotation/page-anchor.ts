import { sql } from "pg-sql";
import type { PageAnchor } from "~/lib/page-anchors/page-anchor-types";
import { clampNullableTimestamp, clampUpdatedAt } from "../clamp-timestamp";
import { getPool } from "../pool";

export interface PageAnchorRow {
  id: string;
  bookId: string;
  kind: string;
  target: string;
  position: number;
  printedPage: number | null;
  text: string | null;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
  cursorTimestamp: string;
}

export async function upsertPageAnchor(userId: string, anchor: PageAnchor): Promise<boolean> {
  const deletedAt = anchor.deletedAt === undefined ? null : new Date(anchor.deletedAt);
  const result = await getPool().query(sql`
    INSERT INTO readmax.page_anchor
      (id, user_id, book_id, kind, target, position, printed_page, text, created_at, updated_at, deleted_at)
    VALUES (
      ${anchor.id},
      ${userId},
      ${anchor.bookId},
      ${anchor.kind},
      ${anchor.target},
      ${anchor.position},
      ${anchor.printedPage ?? null},
      ${anchor.text ?? null},
      ${clampUpdatedAt(new Date(anchor.createdAt))},
      ${clampUpdatedAt(new Date(anchor.updatedAt))},
      ${clampNullableTimestamp(deletedAt)}
    )
    ON CONFLICT (id) DO UPDATE
      SET book_id = EXCLUDED.book_id,
          kind = EXCLUDED.kind,
          target = EXCLUDED.target,
          position = EXCLUDED.position,
          printed_page = EXCLUDED.printed_page,
          text = EXCLUDED.text,
          updated_at = EXCLUDED.updated_at,
          deleted_at = EXCLUDED.deleted_at
      WHERE readmax.page_anchor.user_id = EXCLUDED.user_id
        AND EXCLUDED.updated_at > readmax.page_anchor.updated_at
    RETURNING id
  `);
  return result.rows.length > 0;
}

export async function isLivePageAnchor(userId: string, anchorId: string): Promise<boolean> {
  const result = await getPool().query(sql`
    SELECT 1
    FROM readmax.page_anchor
    WHERE id = ${anchorId}
      AND user_id = ${userId}
      AND deleted_at IS NULL
  `);
  return result.rows.length > 0;
}

export async function getPageAnchorsByUserSince(
  userId: string,
  cursorTimestamp: string,
  limit: number,
  cursorId: string | null,
): Promise<PageAnchorRow[]> {
  const result = await getPool().query<PageAnchorRow>(sql`
    SELECT
      id,
      book_id AS "bookId",
      kind,
      target,
      position,
      printed_page AS "printedPage",
      text,
      created_at AS "createdAt",
      updated_at AS "updatedAt",
      deleted_at AS "deletedAt",
      updated_at::text AS "cursorTimestamp"
    FROM readmax.page_anchor
    WHERE user_id = ${userId}
      AND (
        updated_at > ${cursorTimestamp}::timestamptz
        OR (updated_at = ${cursorTimestamp}::timestamptz AND id > ${cursorId}::uuid)
      )
    ORDER BY updated_at ASC, id ASC
    LIMIT ${limit}
  `);
  return result.rows;
}
