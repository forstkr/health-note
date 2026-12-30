import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { hasAnyActiveWeightSession } from "./lib/weightRepo";
import "./styles/app.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

if ("serviceWorker" in navigator) {
  let reloading = false;
  let pendingReload = false;

  const reloadIfSafe = () => {
    if (reloading) return;
    if (hasAnyActiveWeightSession()) {
      pendingReload = true;
      return;
    }
    reloading = true;
    window.location.reload();
  };

  navigator.serviceWorker.addEventListener("controllerchange", () => {
    reloadIfSafe();
  });

  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("./sw.js", { updateViaCache: "none" })
      .then((reg) => {
        if (!hasAnyActiveWeightSession()) {
          void reg.update();
        }
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState !== "visible") return;
          if (hasAnyActiveWeightSession()) return;
          if (pendingReload) {
            reloadIfSafe();
            return;
          }
          void reg.update();
        });
      })
      .catch(() => {});
  });
}
