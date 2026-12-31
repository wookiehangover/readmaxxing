import {
  mergeAttributes,
  Node,
  ReactNodeViewRenderer,
  type ReactNodeViewProps,
} from "@tiptap/react";
import type { ComponentType } from "react";

export interface PagePhotoAttrs {
  anchorId: string;
  printedPage: number | null;
}

export const PagePhoto = Node.create<{ component: ComponentType<ReactNodeViewProps> | null }>({
  name: "pagePhoto",
  group: "block",
  atom: true,
  draggable: true,

  addOptions() {
    return { component: null };
  },

  addAttributes() {
    return {
      anchorId: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-anchor-id"),
        renderHTML: (attributes) => ({ "data-anchor-id": attributes.anchorId }),
      },
      printedPage: {
        default: null,
        parseHTML: (element) => Number(element.getAttribute("data-printed-page")) || null,
        renderHTML: (attributes) =>
          attributes.printedPage == null ? {} : { "data-printed-page": attributes.printedPage },
      },
    };
  },

  parseHTML() {
    return [{ tag: "div[data-page-photo]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { "data-page-photo": "" })];
  },

  addNodeView() {
    const { component } = this.options;
    if (!component) return null;
    return ReactNodeViewRenderer(component, {
      stopEvent: ({ event }) => !event.type.startsWith("drag") && event.type !== "drop",
    });
  },
});
