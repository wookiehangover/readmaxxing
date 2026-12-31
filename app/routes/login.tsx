import { useState } from "react";
import { redirect, useNavigate, useSearchParams } from "react-router";
import { Loader2 } from "lucide-react";
import type { Route } from "./+types/login";
import { Button } from "~/components/ui/button";
import { BookService } from "~/lib/stores/book-store";
import { authService } from "~/lib/auth-service";
import { registerRequested, signInRequested } from "~/lib/themis/auth-session/auth-session-slice";
import { useAppStore } from "~/lib/themis/provider";

export function meta(_args: Route.MetaArgs) {
  return [{ title: "Log in — Readmaxxing" }];
}

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === "object" && "cause" in err) {
    const cause = err.cause;
    if (cause instanceof Error) return cause.message;
    if (typeof cause === "string") return cause;
  }
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === "string") return err;
  return fallback;
}

async function pathAfterSignIn(bookId: string | null): Promise<string> {
  if (!bookId) return "/";
  const book = await BookService.getBookIncludingDeleted(bookId).catch(() => null);
  if (!book) return "/";
  if (!book.deletedAt) return `/books/${book.id}`;
  const adopted = (await BookService.getBooks()).find(
    ({ fileHash }) => fileHash !== undefined && fileHash === book.fileHash,
  );
  return adopted ? `/books/${adopted.id}` : "/";
}

export async function clientLoader() {
  const session = await authService.getSession();
  if (session.user) {
    throw redirect("/");
  }
  return {};
}

clientLoader.hydrate = true as const;

export function HydrateFallback() {
  return (
    <div className="flex h-dvh items-center justify-center">
      <p className="text-muted-foreground">Loading…</p>
    </div>
  );
}

export default function LoginRoute() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const store = useAppStore();
  const [error, setError] = useState<string | null>(null);
  const [loadingAction, setLoadingAction] = useState<"register" | "signin" | null>(null);

  function authenticateAndWait(operation: "register" | "signin") {
    return new Promise<void>((resolve, reject) => {
      store.dispatch(
        operation === "register"
          ? registerRequested("Reader", () => resolve(), reject, true)
          : signInRequested(() => resolve(), reject, true),
      );
    });
  }

  async function handleRegister() {
    setError(null);
    setLoadingAction("register");
    try {
      await authenticateAndWait("register");
      navigate(await pathAfterSignIn(searchParams.get("book")), { replace: true });
    } catch (err: unknown) {
      if (err instanceof Response) return;
      console.error("Register failed:", err);
      setError(extractErrorMessage(err, "Registration failed. Please try again."));
    } finally {
      setLoadingAction(null);
    }
  }

  async function handleSignIn() {
    setError(null);
    setLoadingAction("signin");
    try {
      await authenticateAndWait("signin");
      navigate(await pathAfterSignIn(searchParams.get("book")), { replace: true });
    } catch (err: unknown) {
      if (err instanceof Response) return;
      console.error("Sign-in failed:", err);
      setError(extractErrorMessage(err, "Sign-in failed. Please try again."));
    } finally {
      setLoadingAction(null);
    }
  }

  const isLoading = loadingAction !== null;
  const magicLinkError =
    searchParams.get("error") === "magic_link"
      ? "That magic link has expired or is invalid. Sign in below."
      : null;
  const displayedError = error ?? magicLinkError;

  return (
    <div className="flex h-dvh items-center justify-center bg-background p-4">
      <div className="flex w-full max-w-sm flex-col gap-6 rounded-lg border bg-card p-8 shadow-sm">
        <div className="flex flex-col items-center gap-2 text-center">
          <h1 className="text-2xl font-bold tracking-tight">Readmaxxing</h1>
          <p className="text-sm text-muted-foreground">Sign in with a passkey to get started.</p>
        </div>

        <div className="flex flex-col gap-3">
          <Button size="lg" disabled={isLoading} onClick={handleRegister}>
            {loadingAction === "register" ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Creating account…
              </>
            ) : (
              "Create account"
            )}
          </Button>
          <Button variant="outline" size="lg" disabled={isLoading} onClick={handleSignIn}>
            {loadingAction === "signin" ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Signing in…
              </>
            ) : (
              "Sign in"
            )}
          </Button>
        </div>

        {displayedError && (
          <p className="text-center text-sm text-destructive" role="alert">
            {displayedError}
          </p>
        )}
      </div>
    </div>
  );
}
