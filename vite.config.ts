import { execFileSync } from "node:child_process"

import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

import { isolation, policy } from "./tools/headers.ts"
import { licenses } from "./tools/licenses.ts"
import { ortMemory } from "./tools/ort-memory.ts"

// The source code of the commit being built, which the app and licenses.txt
// link to, as the GPL asks of a build that is handed out.
const commit = execFileSync("git", ["rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim()
const source = `https://github.com/chemerysov/reader.chemerysov.dev/tree/${commit}`
const notices = licenses({ source })

export default defineConfig({
  plugins: [react(), tailwindcss(), notices.page],
  define: {
    "import.meta.env.VITE_SOURCE_URL": JSON.stringify(source),
  },
  // The @/ imports, as the tsconfig's paths define them.
  resolve: {
    tsconfigPaths: true,
  },
  // The development server runs inline code, so only the built app is served
  // with the content policy.
  server: {
    port: 8011,
    strictPort: true,
    headers: isolation,
  },
  preview: {
    port: 8011,
    strictPort: true,
    headers: { ...isolation, ...policy },
  },
  worker: {
    format: "es",
    plugins: () => [ortMemory(), notices.worker],
  },
})
