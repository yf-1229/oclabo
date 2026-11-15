import CssBaseline from "@mui/material/CssBaseline";
import { ThemeProvider } from "@mui/material/styles";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { ConfirmProvider } from "./confirm";
import { theme } from "./theme";

const preview = import.meta.env.DEV && new URLSearchParams(window.location.search).has("preview");

if (preview) {
  const { installPreviewFixtures, runPreviewAutomation } = await import("./preview");
  installPreviewFixtures();
  const requestedMode = new URLSearchParams(window.location.search).get("mode");
  if (requestedMode === "dark" || requestedMode === "light") {
    localStorage.setItem("mui-mode", requestedMode);
  }
  window.addEventListener("error", (event) => {
    const el = document.getElementById("root");
    if (el) el.textContent = `ERROR: ${event.message}`;
  });
  window.addEventListener("unhandledrejection", (event) => {
    const el = document.getElementById("root");
    if (el) el.textContent = `REJECT: ${String((event as PromiseRejectionEvent).reason)}`;
  });
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <ConfirmProvider>
          <App />
        </ConfirmProvider>
      </ThemeProvider>
    </StrictMode>,
  );
  void runPreviewAutomation();
} else {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <ConfirmProvider>
          <App />
        </ConfirmProvider>
      </ThemeProvider>
    </StrictMode>,
  );
}
