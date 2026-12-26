import type { Page } from "@playwright/test";
import type { PhotoReading } from "../../app/lib/page-anchors/photo-reading-schema";

const PAGE_PARAGRAPHS = [
  "secret griefs of wild, unknown men. Most of the confidences were unsought—frequently I have feigned sleep, preoccupation, or a hostile levity when I realized by some unmistakable sign that an intimate revelation was quivering on the horizon; for the intimate revelations of young men, or at least the terms in which they express them, are usually plagiaristic and marred by obvious suppressions. <u>Reserving judgements is a matter of infinite hope.</u> I am still a little afraid of missing something if I forget that, as my father snobbishly suggested, and I snobbishly repeat, a sense of the fundamental decencies is parcelled out unequally at birth.",
  "And, after boasting this way of my tolerance, I come to the admission that it has a limit. Conduct may be founded on the hard rock or the wet marshes, but after a certain point I don’t care what it’s founded on. When I came back from the East last autumn I felt that I wanted the world to be in uniform and at a sort of moral attention forever; I wanted no more riotous excursions with privileged glimpses into the human heart. Only Gatsby, the man who gives his name to this book, was exempt from my reaction—Gatsby, who represented everything for which I have an unaffected scorn. <u>If personality is an unbroken series of successful gestures, then there was something gorgeous about him,</u> some heightened sensitivity to the promises of life, as if he were related to one of those intricate machines that register earthquakes ten thousand miles away.",
];

const BOOK_PAGE_HTML = `<style>
  body{margin:0;width:900px;height:1200px;background:#6d5c4b;overflow:hidden}
  .page{position:absolute;inset:35px 40px;padding:80px 190px 60px 90px;box-sizing:border-box;background:linear-gradient(90deg,#cfc4ab,#f3ecda 12%,#efe6d0);transform:rotate(-1.2deg);font:25px/1.55 Georgia,serif;color:#28231c;text-align:justify}
  p{margin:0;text-indent:1.5em} p:first-of-type{text-indent:0}
  u{text-decoration:underline wavy #2d4fae 1.5px;text-underline-offset:5px}
  .note{position:absolute;right:14px;width:165px;font:italic 27px/1.15 "Comic Sans MS","Segoe Script",cursive;color:#2d4fae;transform:rotate(-5deg);text-align:left}
  .number{position:absolute;bottom:26px;left:0;right:0;text-align:center;font-size:21px}
</style><div class="page">${PAGE_PARAGRAPHS.map((text) => `<p>${text}</p>`).join("")}
<div class="note" style="top:370px">but he judges everyone!</div><div class="number">2</div></div>`;

const NOTES_HTML = `<style>
  body{margin:0;width:900px;height:1200px;background:repeating-linear-gradient(#faf8f0 0 47px,#b9cbe0 47px 48px);overflow:hidden}
  div{padding:48px 70px;font:italic 32px/48px "Comic Sans MS","Segoe Script",cursive;color:#1f2a44}
</style><div>Gatsby, ch. 1<br><br>- Nick says he reserves judgement, then judges for the whole book<br>- green light = hope or distance?<br><br>Ask the group: who is telling the truth here?</div>`;

async function photograph(page: Page, html: string): Promise<Buffer> {
  const camera = await page.context().newPage();
  await camera.setViewportSize({ width: 900, height: 1200 });
  await camera.setContent(html);
  const photo = await camera.screenshot({ type: "jpeg", quality: 85 });
  await camera.close();
  return photo;
}

export const photographBookPage = (page: Page) => photograph(page, BOOK_PAGE_HTML);
export const photographNotes = (page: Page) => photograph(page, NOTES_HTML);

export const bookPageReading: PhotoReading = {
  kind: "book_page",
  printedPage: 2,
  pageText: PAGE_PARAGRAPHS.join("\n")
    .replace(/<\/?u>/g, "")
    .replace("unmistakable", "unmis-\ntakable")
    .replace("plagiaristic", "plagiarlstic"),
  passages: [
    {
      quote: "Reserving judgments is a matter of infinite hope.",
      before: "marred by obvious suppressions.",
      note: "but he judges everyone!",
    },
    {
      quote:
        "If personality is an unbroken series of succesful gestures, then there was something gorgeous about him,",
      before: "I have an unaffected scorn.",
      note: null,
    },
  ],
  notes: "",
};

export const notesReading: PhotoReading = {
  kind: "handwritten_notes",
  printedPage: null,
  pageText: "",
  passages: [],
  notes:
    "## Gatsby, ch. 1\n\n- Nick says he reserves judgement, then judges for the whole book\n- green light = hope or distance?\n\nAsk the group: who is telling the truth here?",
};

export const otherBookReading: PhotoReading = {
  kind: "book_page",
  printedPage: 88,
  pageText:
    "Call me Ishmael. Some years ago, never mind how long precisely, having little or no money in my purse, and nothing particular to interest me on shore, I thought I would sail about a little.",
  passages: [
    {
      quote:
        "having little or no money in my purse, and nothing particular to interest me on shore",
      before: "never mind how long precisely,",
      note: null,
    },
  ],
  notes: "",
};

export const pdfPageReading: PhotoReading = {
  kind: "book_page",
  printedPage: 12,
  pageText:
    "Page 2: Continued. This is the second page of the test PDF. Testing search functionality: the word elephant appears exactly once.",
  passages: [
    {
      quote: "the word elephant appears exactly once.",
      before: "Testing search functionality:",
      note: null,
    },
  ],
  notes: "",
};
