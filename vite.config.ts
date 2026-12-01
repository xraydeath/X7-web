import { defineConfig } from "vite";
import preact from "@preact/preset-vite";

// base: "./" — сборку можно открыть с любого пути (GitHub Pages, локальный сервер).
export default defineConfig({
  base: "./",
  plugins: [preact()],
  server: { port: 5174 },
});
