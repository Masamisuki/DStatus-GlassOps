import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { dstatusThemePlugin } from "dstatus/theme-vite";

export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss(), dstatusThemePlugin()],
  // Tailwind 由 Vite 插件处理，避免嵌套工程再加载上级目录的 PostCSS 配置。
  css: { postcss: {} },
  build: {
    outDir: "dist",
    sourcemap: false
  }
});
