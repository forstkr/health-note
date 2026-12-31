import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: "./",
  plugins: [react()],
  build: {
    outDir: "dist",
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (id.includes("firebase/firestore") || id.includes("@firebase/firestore")) {
            return "firebase-firestore";
          }
          if (id.includes("firebase/auth") || id.includes("@firebase/auth")) {
            return "firebase-auth";
          }
          if (id.includes("firebase/ai") || id.includes("@firebase/ai")) {
            return "firebase-ai";
          }
          if (id.includes("firebase") || id.includes("@firebase")) {
            return "firebase-core";
          }
          if (id.includes("react-dom") || id.includes("/react/")) {
            return "react-vendor";
          }
          return undefined;
        }
      }
    }
  }
});
