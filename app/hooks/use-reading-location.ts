import { useEffect } from "react";
import { useWorkspace, type BookPositionRange } from "~/lib/context/workspace-context";

export function useReadingLocation(
  bookId: string,
  chapterLabel: string | null,
  currentPage: number | null,
  totalPages: number | null,
  position: BookPositionRange | null,
) {
  const { setReadingLocation } = useWorkspace();
  const start = position?.start ?? null;
  const end = position?.end ?? null;

  useEffect(() => {
    setReadingLocation(bookId, {
      chapterLabel,
      currentPage,
      totalPages,
      position: start === null || end === null ? null : { start, end },
    });
  }, [bookId, chapterLabel, currentPage, end, setReadingLocation, start, totalPages]);
}
