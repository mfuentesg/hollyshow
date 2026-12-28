import "@hollyshow/ui/src/tokens.css";
import "./styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { getLang } from "./lib/i18n";
import { paintTheme, savedTheme } from "./lib/theme";

document.documentElement.lang = getLang();
paintTheme(savedTheme());

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
