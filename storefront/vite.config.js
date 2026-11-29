import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { validateEnv } from "./src/config/validateEnv.js";

export default defineConfig(({ command, mode }) => {
  const source = {
    ...loadEnv(mode, process.cwd(), "VITE_"),
    ...process.env
  };

  const isBuild = command === "build";
  const isLocalBuild = isBuild && mode === "local-build";

  if (
    isLocalBuild &&
    process.env.NODE_ENV !== "development"
  ) {
    throw new Error(
      "Local build requires NODE_ENV=development"
    );
  }

  validateEnv(
    source,
    isBuild && !isLocalBuild
  );

  return {
    plugins: [react()],

    build: {
      outDir: isLocalBuild ? "dist-local" : "dist"
    },

    server: {
      host: "localhost",
      port: 5173,
      strictPort: true
    },

    preview: {
      host: "localhost",
      port: 4173,
      strictPort: true
    }
  };
});
