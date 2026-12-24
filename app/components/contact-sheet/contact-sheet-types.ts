export interface ContactSheetPage {
  readonly key: string;
  readonly label: string;
}

export interface ContactSheetChapter {
  readonly label: string;
  readonly pageIndex: number;
}

export interface ContactSheetGrid {
  readonly columns: number;
  readonly tileWidth: number;
  readonly tileHeight: number;
  readonly gap: number;
  readonly rowHeight: number;
  readonly paddingInline: number;
  readonly paddingBlock: number;
}

export interface ContactSheetWindow extends ContactSheetGrid {
  readonly firstRow: number;
  readonly lastRow: number;
  readonly rowPoolSize: number;
}

export function chapterAtPage(
  chapters: readonly ContactSheetChapter[],
  pageIndex: number,
): ContactSheetChapter | null {
  let current: ContactSheetChapter | null = null;
  for (const chapter of chapters) {
    if (chapter.pageIndex <= pageIndex && (!current || chapter.pageIndex >= current.pageIndex))
      current = chapter;
  }
  return current;
}
