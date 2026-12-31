import { expect, it } from "vitest";
import { chatToMarkdown } from "../export/chat-markdown";

const session = { id: "s", title: "Notes", activeStreamId: null };
const message = {
  id: "m",
  sessionId: "s",
  role: "user",
  content: "legacy",
  parts: null,
  createdAt: new Date(0),
};
const part = { type: "text", text: "first" };

it.each([
  ["legacy content", null, "legacy"],
  ["empty parts", [], "legacy"],
  ["malformed parts", part, "legacy"],
  ["non-string text", [{ type: "text", text: 42 }], "legacy"],
  ["structured content overrides legacy", [part], "first"],
  ["private reasoning excluded", [null, { type: "reasoning", text: "private" }, part], "first"],
  ["paragraph order", [part, { type: "text", text: "second" }], "first\n\nsecond"],
] as const)("exports %s", (_, parts, expected) => {
  expect(chatToMarkdown(session, [{ ...message, parts }])).toBe(
    "# Notes\n\nSession: s\n\n## You\n\n" + expected,
  );
});
it("skips empty messages while preserving speaker order", () => {
  expect(
    chatToMarkdown(session, [
      message,
      { ...message, content: null },
      { ...message, role: "assistant", content: "reply" },
    ]),
  ).toBe("# Notes\n\nSession: s\n\n## You\n\nlegacy\n\n## Assistant\n\nreply");
});
it("keeps multiline titles in one heading", () => {
  expect(chatToMarkdown({ ...session, title: "One\r\n# Two" }, [])).toBe(
    "# One # Two\n\nSession: s",
  );
});
it("flags partial exports before saved messages", () => {
  expect(chatToMarkdown({ ...session, activeStreamId: "stream" }, [message])).toMatch(
    /still being generated[\s\S]+## You/,
  );
});
