import { privateJson, readJsonObject } from "~/lib/private-json";
import { requireAuth } from "~/lib/database/auth-middleware";
import { insertBugReport } from "~/lib/database/bug-report/bug-report";

const MAX_MESSAGE_LENGTH = 5000;

interface BugReportRequestBody {
  message?: unknown;
  context?: unknown;
}

export async function action({ request }: { request: Request }) {
  if (request.method !== "POST") {
    return privateJson(
      { error: "Method not allowed" },
      { status: 405, headers: { Allow: "POST" } },
    );
  }

  if (!process.env.DATABASE_URL) {
    return privateJson({ error: "not_configured" }, { status: 503 });
  }

  const { userId } = await requireAuth(request);

  const body = (await readJsonObject(request)) as BugReportRequestBody | null;
  if (!body) {
    return privateJson({ error: "invalid_message" }, { status: 400 });
  }

  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (message.length === 0 || message.length > MAX_MESSAGE_LENGTH) {
    return privateJson({ error: "invalid_message" }, { status: 400 });
  }

  let context: Record<string, unknown> | null = null;
  if (body.context != null) {
    if (!isRecord(body.context)) {
      return privateJson({ error: "invalid_context" }, { status: 400 });
    }
    context = body.context;
  }

  const report = await insertBugReport({
    userId,
    message,
    context,
  });

  if (!report) {
    return privateJson({ error: "failed_to_create" }, { status: 500 });
  }

  return privateJson({ id: report.id }, { status: 201 });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
