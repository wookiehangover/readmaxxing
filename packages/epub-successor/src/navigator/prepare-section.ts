import {
  assembleSectionDocument,
  type ContentTransform,
} from "../content-pipeline/content-pipeline";
import type { PublicationPath } from "../publication-model/paths";
import {
  type ResourceUrlLease,
  type ResourceUrlManager,
  type ResourceUrlScope,
  rewriteXhtml,
} from "../resource-loader/urls";
import { buildPreferenceCss, type NavigatorPreferences } from "./preferences";

const DEFAULT_READER_CSS =
  "html,body{box-sizing:border-box;margin:0;min-height:100%;}body{overflow-wrap:anywhere;}";

export interface PreparedSection {
  readonly href: PublicationPath;
  readonly spineIndex: number;
  readonly scope: ResourceUrlScope;
  readonly documentLease: ResourceUrlLease;
}

export interface PrepareSectionOptions {
  readonly urlManager: ResourceUrlManager;
  readonly href: PublicationPath;
  readonly spineIndex: number;
  readonly documentKey: number | string;
  readonly preferences: NavigatorPreferences;
  readonly transforms?: readonly ContentTransform[];
  readonly signal: AbortSignal;
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw new DOMException("Navigation was aborted", "AbortError");
}

export async function prepareSection(options: PrepareSectionOptions): Promise<PreparedSection> {
  const { urlManager, href, spineIndex, documentKey, preferences, transforms, signal } = options;
  const scope = urlManager.createScope();
  let documentLease: ResourceUrlLease | undefined;
  try {
    const source = await urlManager.provider.readText(href, signal);
    const rewritten = await rewriteXhtml(source, href, scope, signal);
    throwIfAborted(signal);
    const document = new DOMParser().parseFromString(rewritten, "application/xhtml+xml");
    if (document.getElementsByTagName("parsererror").length > 0) {
      throw new Error(`Cannot render malformed publication section: ${href}`);
    }
    const assembled = assembleSectionDocument(document, {
      context: { sectionHref: href, spineIndex },
      transforms,
      readerBaseCss: preferences.readerBaseCss ?? DEFAULT_READER_CSS,
      preferenceCss: buildPreferenceCss(preferences),
    });
    documentLease = await urlManager.acquireGenerated(
      `section:${documentKey}:${href}`,
      href,
      assembled.html,
      "application/xhtml+xml",
      signal,
    );
    return { href, spineIndex, scope, documentLease };
  } catch (cause) {
    documentLease?.dispose();
    scope.dispose();
    throwIfAborted(signal);
    throw cause;
  }
}
