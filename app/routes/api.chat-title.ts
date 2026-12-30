import { privateJson, readJsonObject } from "~/lib/private-json";
import { generateText, type UIMessage } from "ai";
import { gateway } from "@ai-sdk/gateway";
import { getSessionFromRequest } from "~/lib/database/auth-middleware";

interface ChatTitleRequestBody {
  messages: UIMessage[];
}

export async function action({ request }: { request: Request }) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return privateJson({ error: "auth_required" }, { status: 401 });
  }

  const body = (await readJsonObject(request)) as ChatTitleRequestBody | null;
  if (!body) {
    return privateJson({ error: "Invalid JSON body" }, { status: 400 });
  }
  const { messages } = body;

  if (
    !messages ||
    !Array.isArray(messages) ||
    messages.length === 0 ||
    messages.some((message) => typeof message?.role !== "string")
  ) {
    return privateJson({ error: "Missing or invalid messages" }, { status: 400 });
  }

  if (messages.length > 10) {
    return privateJson({ error: "Too many messages for title generation" }, { status: 400 });
  }

  const historyString = messages
    .slice(0, 6)
    .map((message) => {
      const textParts = Array.isArray(message.parts)
        ? message.parts
            .filter(
              (p): p is { type: "text"; text: string } =>
                p?.type === "text" && typeof p.text === "string",
            )
            .map((p) => p.text)
            .join("\n")
        : "";
      return `<message role="${message.role}">\n${textParts}\n</message>`;
    })
    .join("\n\n");

  const { text } = await generateText({
    model: gateway("openai/gpt-6-luna"),
    instructions:
      "You are an expert at creating short titles for reading discussion sessions. Given the conversation, create a concise title that captures the main topic being discussed about the book. The title should be 50 characters or less. ONLY RESPOND WITH THE TITLE TEXT, no quotes, no preamble, no other text.",
    messages: [
      {
        role: "user",
        content: `Here is the conversation so far:\n\n${historyString}\n\nRemember: ONLY RESPOND WITH THE TITLE TEXT, no quotes, no preamble.`,
      },
    ],
  });

  return privateJson({ title: text.trim() });
}
