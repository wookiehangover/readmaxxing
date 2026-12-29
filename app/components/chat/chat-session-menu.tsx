import { useCallback } from "react";
import { Check, Trash2 } from "lucide-react";
import { GlassMenuItem } from "@glass-hq/liquid-glass/react";
import { ActionMenuGroup, ActionMenuItem, useIsGlassMenu } from "~/components/ui/action-menu";
import { DropdownMenuItem } from "~/components/ui/dropdown-menu";
import { deleteChatSessionRequested } from "~/lib/themis/chat-sessions/chat-sessions-slice";
import { useAppStore } from "~/lib/themis/provider";

function formatRelativeTime(timestamp: number): string {
  const seconds = Math.floor((Date.now() - timestamp) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  return `${months}mo ago`;
}

interface ChatRecentSessionsMenuProps {
  bookId: string;
  activeSessionId: string | null;
  onSwitchSession: (sessionId: string) => void;
  onNewSession: () => void;
}

export function ChatRecentSessionsMenu({
  bookId,
  activeSessionId,
  onSwitchSession,
  onNewSession,
}: ChatRecentSessionsMenuProps) {
  const store = useAppStore();
  const glass = useIsGlassMenu();
  const sessions = store.chatSessionsSelectors.selectRecentSessionsByBook.useValue(bookId);

  const handleDelete = useCallback(
    (event: React.MouseEvent, sessionId: string) => {
      event.stopPropagation();
      store.dispatch(
        deleteChatSessionRequested(
          bookId,
          sessionId,
          (nextActiveId) => {
            if (sessionId === activeSessionId && !nextActiveId) onNewSession();
          },
          (error) => console.error("Failed to delete chat session:", error),
        ),
      );
    },
    [activeSessionId, bookId, onNewSession, store],
  );

  return (
    <ActionMenuGroup>
      {sessions.length === 0 ? (
        <ActionMenuItem disabled>No recent chats</ActionMenuItem>
      ) : (
        sessions.map((session) =>
          glass ? (
            <div key={session.id} className="flex items-center">
              <GlassMenuItem
                className="min-w-0 flex-1"
                checked={session.id === activeSessionId}
                detail={formatRelativeTime(session.updatedAt)}
                onSelect={() => {
                  if (session.id !== activeSessionId) onSwitchSession(session.id);
                }}
              >
                <span className="block truncate">{session.title || "Untitled"}</span>
              </GlassMenuItem>
              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                data-lg-row=""
                className="size-10 min-h-0 shrink-0 justify-center p-0"
                onClick={(event) => handleDelete(event, session.id)}
                title="Delete session"
              >
                <Trash2 className="size-4" />
                <span className="sr-only">Delete {session.title || "Untitled"}</span>
              </button>
            </div>
          ) : (
            <DropdownMenuItem
              key={session.id}
              onClick={() => {
                if (session.id !== activeSessionId) onSwitchSession(session.id);
              }}
            >
              <span className="min-w-0 flex-1 truncate">{session.title || "Untitled"}</span>
              <span className="text-xs text-muted-foreground">
                {formatRelativeTime(session.updatedAt)}
              </span>
              {session.id === activeSessionId ? <Check className="ml-auto" /> : null}
              <button
                type="button"
                className="ml-auto rounded p-0.5 text-muted-foreground hover:text-destructive"
                onClick={(event) => handleDelete(event, session.id)}
                title="Delete session"
              >
                <Trash2 />
                <span className="sr-only">Delete {session.title || "Untitled"}</span>
              </button>
            </DropdownMenuItem>
          ),
        )
      )}
    </ActionMenuGroup>
  );
}
