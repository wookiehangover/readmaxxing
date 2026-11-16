import { Node, mergeAttributes } from "@tiptap/react";
import { ReactNodeViewRenderer } from "@tiptap/react";
import type { ComponentType } from "react";

export interface HighlightReferenceAttrs {
  highlightId: string;
  cfiRange: string;
  text: string;
  chapter?: string | null;
  page?: number | null;
}

declare module "@tiptap/react" {
  interface Commands<ReturnType> {
    highlightReference: {
      insertHighlightReference: (attrs: HighlightReferenceAttrs) => ReturnType;
    };
  }
}

export interface HighlightReferenceStorage {
  onNavigateToHighlight: ((cfi: string) => void | Promise<void>) | null;
  onDeleteHighlight: ((highlightId: string, cfiRange: string) => void) | null;
}

export const HighlightReference = Node.create<
  { component: ComponentType<any> },
  HighlightReferenceStorage
>({
  name: "highlightReference",
  group: "block",
  atom: true,
  draggable: true,

  addStorage() {
    return {
      onNavigateToHighlight: null,
      onDeleteHighlight: null,
    };
  },

  addAttributes() {
    return {
      highlightId: { default: null },
      cfiRange: { default: null },
      text: { default: "" },
      chapter: { default: null },
      page: {
        default: null,
        parseHTML: (element: HTMLElement) => {
          const page = Number(element.getAttribute("page"));
          return Number.isInteger(page) && page > 0 ? page : null;
        },
      },
    };
  },

  parseHTML() {
    return [{ tag: "div[data-highlight-reference]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { "data-highlight-reference": "" })];
  },

  addCommands() {
    return {
      insertHighlightReference:
        (attrs: HighlightReferenceAttrs) =>
        ({ commands }) => {
          return commands.insertContent({
            type: this.name,
            attrs,
          });
        },
    };
  },

  addNodeView() {
    // The component is set via extension options to avoid circular imports
    const component = this.options.component as ComponentType<any>;
    if (!component) {
      throw new Error("HighlightReference: component option is required");
    }
    return ReactNodeViewRenderer(component, {
      stopEvent: ({ event }) => {
        // Let click/mouse events pass through to the React component
        return event.type === "click" || event.type === "mousedown" || event.type === "mouseup";
      },
    });
  },
});
