import { useEffect, useState } from "react";
import { useBlobObjectUrl } from "~/hooks/use-blob-object-url";
import { PageAnchorService } from "~/lib/stores/page-anchor-store";

export function usePagePhoto(anchorId: string): { url: string | null; missing: boolean } {
  const [result, setResult] = useState<{ id: string; blob: Blob | null } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void PageAnchorService.getPhoto(anchorId)
      .catch(() => null)
      .then((blob) => {
        if (!cancelled) setResult({ id: anchorId, blob });
      });
    return () => {
      cancelled = true;
    };
  }, [anchorId]);

  const blob = result?.id === anchorId ? result.blob : null;
  const url = useBlobObjectUrl(blob, blob ? anchorId : null);
  return { url, missing: result?.id === anchorId && result.blob === null };
}
