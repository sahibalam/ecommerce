import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { validateEnv } from "./src/config/validateEnv.js";

export default defineConfig(({ command, mode }) => {
  const source = {
    ...loadEnv(mode, process.cwd(), "VITE_"),
    ...process.env
  };

  validateEnv(source, command === "build");

  return {
    plugins: [react()],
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
