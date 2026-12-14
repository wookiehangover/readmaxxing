import { basename, sep } from "node:path";

const storeModule = "app/lib/sync/stores.ts";
const syncListenerModule = "app/hooks/use-sync-listener.ts";
const syncEngineModule = "app/lib/sync/use-sync.ts";
const browserRoutes = new Set([
  "app-frame.tsx",
  "book-details.tsx",
  "book-reader.tsx",
  "books.tsx",
  "debug.reading-agent.tsx",
  "settings.tsx",
  "workspace-library.tsx",
  "workspace-standard-ebooks.tsx",
  "workspace.tsx",
]);

function isForwardedExport(node) {
  return (
    node.type === "ExportAllDeclaration" ||
    (node.type === "ExportNamedDeclaration" && node.source !== null)
  );
}

const architecture = {
  meta: { type: "problem", schema: [] },
  create(context) {
    const file = (context.physicalFilename ?? context.filename).split(sep).join("/");
    const isBrowserRoute = file.includes("/app/routes/") && browserRoutes.has(basename(file));

    function report(node, message) {
      context.report({ node, message });
    }

    function checkExportedName(node, name) {
      if (isBrowserRoute && name === "loader") {
        report(node, "Use clientLoader for this browser-only route.");
      }
    }

    return {
      Program(node) {
        if (
          /\/index\.[cm]?[jt]sx?$/.test(file) &&
          node.body.length &&
          node.body.every(isForwardedExport)
        ) {
          report(node.body[0], "Import from the source module instead of adding an index barrel.");
        }
      },
      ImportDeclaration(node) {
        const source = node.source.value;
        if (source === "idb-keyval" && !file.endsWith(`/${storeModule}`)) {
          for (const specifier of node.specifiers) {
            if (
              specifier.type === "ImportNamespaceSpecifier" ||
              specifier.imported?.name === "createStore" ||
              specifier.imported?.value === "createStore"
            ) {
              report(specifier, `Create IndexedDB stores in ${storeModule}.`);
            }
          }
        }
        if (source.startsWith("@radix-ui/") || source === "radix-ui") {
          report(node.source, "Use the existing Base UI primitives.");
        }
        if (/^@augmentcode\/themis\/(?:svelte|streaming)-store(?:\/|$)/.test(source)) {
          report(node.source, "Use the application ReactStore.");
        }
      },
      ExportNamedDeclaration(node) {
        checkExportedName(node, node.declaration?.id?.name);
        for (const declaration of node.declaration?.declarations ?? []) {
          checkExportedName(declaration, declaration.id.name);
        }
        for (const specifier of node.specifiers) {
          checkExportedName(specifier, specifier.exported.name ?? specifier.exported.value);
        }
      },
      CallExpression(node) {
        const { callee } = node;
        if (callee.type !== "MemberExpression") return;
        const method = callee.computed ? callee.property.value : callee.property.name;
        if (method !== "addEventListener") return;
        const event = node.arguments[0]?.value;
        if (event === "sync:entity-updated" && !file.endsWith(`/${syncListenerModule}`)) {
          report(node, "Subscribe to entity changes with useSyncListener.");
        }
        if (event === "sync:push-needed" && !file.endsWith(`/${syncEngineModule}`)) {
          report(node, "The sync engine owns the push-needed listener.");
        }
      },
    };
  },
};

export default {
  meta: { name: "app-architecture" },
  rules: { boundaries: architecture },
};
