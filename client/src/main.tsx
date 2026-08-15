import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { initTheme } from "@/store/themeStore";
import { AppProviders } from "@/providers";
import "./index.css";
import App from "./App.tsx";

initTheme();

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
