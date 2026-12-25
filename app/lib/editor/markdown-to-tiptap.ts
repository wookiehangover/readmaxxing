import { type JSONContent, Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "tiptap-markdown";

export function markdownToTiptapJson(
  markdown: string,
  { keepLineBreaks = false }: { keepLineBreaks?: boolean } = {},
): JSONContent {
  const editor = new Editor({
    extensions: [
      StarterKit,
      Markdown.configure({
        html: false,
        breaks: keepLineBreaks,
      }),
    ],
    content: markdown,
  });

  const json = editor.getJSON();
  editor.destroy();
  return json;
}
