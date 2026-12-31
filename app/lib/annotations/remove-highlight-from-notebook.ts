import type { JSONContent } from "@tiptap/react";
import { AnnotationService, type Notebook } from "~/lib/stores/annotations-store";

type NodeFilter = (node: JSONContent) => boolean;

function withoutNodes(node: JSONContent, removes: NodeFilter): JSONContent {
  if (!node.content) return node;
  return {
    ...node,
    content: node.content
      .filter((child) => !removes(child))
      .map((child) => withoutNodes(child, removes)),
  };
}

async function removeFromNotebook(bookId: string, removes: NodeFilter): Promise<Notebook | null> {
  const notebook = await AnnotationService.getNotebook(bookId);
  if (!notebook?.content) return null;
  const content = withoutNodes(notebook.content, removes);
  if (JSON.stringify(content) === JSON.stringify(notebook.content)) return null;
  return AnnotationService.saveNotebook({ bookId, content, updatedAt: Date.now() });
}

export async function removeHighlightReferenceFromNotebook(
  bookId: string,
  highlightId: string,
): Promise<Notebook | null> {
  return removeFromNotebook(
    bookId,
    (node) => node.type === "highlightReference" && node.attrs?.highlightId === highlightId,
  );
}

export async function removePhotoFromNotebook(
  bookId: string,
  anchorId: string,
): Promise<Notebook | null> {
  return removeFromNotebook(
    bookId,
    (node) => node.type === "pagePhoto" && node.attrs?.anchorId === anchorId,
  );
}
