import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

// jsdom keeps the document between tests in a file; without this, a query like
// getByRole can match an element rendered by a previous test.
afterEach(() => {
  cleanup();
  localStorage.clear();
});
