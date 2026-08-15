import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * The last line before a white screen.
 *
 * React unmounts the entire tree when a render throws, so without this a single
 * bad value — a null where a component indexed into an object, say — takes the
 * whole app down to a blank page with no indication that anything happened.
 * That is the worst possible failure mode: the user cannot tell it apart from a
 * network problem, and nothing suggests a next step.
 *
 * Still a class component because there is no hook equivalent;
 * `componentDidCatch` has no functional counterpart in React 19.
 *
 * Deliberately *not* a substitute for query error handling. TanStack Query
 * failures are values, handled with `ErrorState` where they occur — this catches
 * only genuine render bugs, which should be rare and are worth surfacing loudly.
 */
export default class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    // No error-reporting service is configured, so the console is the only
    // place this can go. Logged rather than swallowed: a boundary that hides
    // the stack makes the bug it caught much harder to fix.
    console.error("Unhandled render error", error, info.componentStack);
  }

  override render(): ReactNode {
    const { error } = this.state;
    if (error === null) return this.props.children;

    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
        <AlertTriangle className="h-10 w-10 text-destructive" aria-hidden />
        <div>
          <h1 className="font-display text-xl font-bold">Something broke on this screen</h1>
          <p className="mt-1 max-w-md text-sm text-muted-foreground">
            This is a bug in the app, not something you did. Your logged entries are stored on the
            server and are unaffected.
          </p>
        </div>
        {/*
          A full reload, not a state reset. Whatever produced the error is
          still in the component tree's props, so clearing the boundary
          typically re-renders straight back into the same throw.
        */}
        <Button onClick={() => window.location.reload()}>Reload the app</Button>
        <details className="max-w-lg text-left">
          <summary className="cursor-pointer text-xs text-muted-foreground">
            Technical details
          </summary>
          <pre className="mt-2 overflow-x-auto rounded-md bg-muted p-3 text-left text-[11px]">
            {error.message}
          </pre>
        </details>
      </div>
    );
  }
}
