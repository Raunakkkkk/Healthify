import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ErrorState from "./ErrorState";
import { ApiError } from "@/lib/api-client";

describe("ErrorState", () => {
  it("announces the failure rather than silently swapping the content", async () => {
    render(
      <ErrorState
        error={new ApiError({ status: 500, code: "INTERNAL_ERROR", message: "Server exploded." })}
      />,
    );

    expect(await screen.findByRole("alert")).toHaveTextContent("Server exploded.");
  });

  it("shows the API's own message, which is written to be read", () => {
    render(
      <ErrorState
        error={
          new ApiError({
            status: 422,
            code: "VALIDATION_ERROR",
            message: "From date is after to date.",
          })
        }
      />,
    );

    expect(screen.getByText("From date is after to date.")).toBeInTheDocument();
  });

  it("replaces an unexpected client-side error with something meaningful", () => {
    // "Cannot read properties of undefined" tells a user nothing actionable.
    render(<ErrorState error={new TypeError("Cannot read properties of undefined")} />);

    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong.");
    expect(screen.queryByText(/properties of undefined/)).not.toBeInTheDocument();
  });

  it("reassures on a network failure that nothing was lost", () => {
    render(
      <ErrorState
        error={
          new ApiError({ status: 0, code: "NETWORK_ERROR", message: "Could not reach the server." })
        }
      />,
    );

    expect(screen.getByText(/entries are safe/i)).toBeInTheDocument();
  });

  it("offers a retry when the caller can retry, and not otherwise", async () => {
    const onRetry = vi.fn();
    const { rerender } = render(<ErrorState error={new Error("x")} onRetry={onRetry} />);

    await userEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(onRetry).toHaveBeenCalledOnce();

    rerender(<ErrorState error={new Error("x")} />);
    expect(screen.queryByRole("button", { name: /try again/i })).not.toBeInTheDocument();
  });
});
