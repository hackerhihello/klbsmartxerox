import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
export default defineConfig({
  base: "./",
  plugins: [react(), tailwind()],
  build: { target: "esnext", chunkSizeWarningLimit: 1500 },
  server: { host: "127.0.0.1" },
});
