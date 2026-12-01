import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { registerSW } from "virtual:pwa-register";

import "./styles/index.css";

import { App } from "./App";
import { captureShare } from "./share/share";
import { setUpAuth } from "./ward";

setUpAuth();
captureShare();

const updateServiceWorker = registerSW({
  onNeedRefresh() {
    const applyWhenHidden = () => {
      if (document.visibilityState !== "hidden") return;
      document.removeEventListener("visibilitychange", applyWhenHidden);
      void updateServiceWorker(true);
    };
    document.addEventListener("visibilitychange", applyWhenHidden);
  },
});

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no #root");
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
