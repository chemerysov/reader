import path from "node:path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

// Cross-origin isolation lets the speech model run on several processor
// threads when the browser has no WebGPU.
const crossOriginIsolation = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src/"),
    },
  },
  server: {
    port: 8011,
    strictPort: true,
    headers: crossOriginIsolation,
  },
  preview: {
    port: 8012,
    strictPort: true,
    headers: crossOriginIsolation,
  },
  worker: {
    format: "es",
  },
})
