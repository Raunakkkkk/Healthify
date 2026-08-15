import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { initTheme } from "@/store/themeStore";
import { useAuthStore } from "@/store/authStore";
import { AppProviders } from "@/providers";
import "./index.css";
import App from "./App.tsx";

// Both read synchronously from localStorage, so running them before the first
// render avoids a flash of the wrong theme and of the signed-out UI.
initTheme();
useAuthStore.getState().hydrate();

const rootElement = document.getElementById("root");
if (rootElement === null) {
  throw new Error("Root element #root is missing from index.html.");
}

createRoot(rootElement).render(
  <StrictMode>
    <AppProviders>
      <App />
    </AppProviders>
  </StrictMode>,
);
