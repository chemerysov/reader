// Serves the build on a port the system picks, with the headers it gets in
// production, so that checks never touch the app's own port, 8011.
// `node tools/serve.mjs` prints the address and runs until stopped; the test
// scripts start one of their own.
import { readFile, stat } from "node:fs/promises"
import { createServer } from "node:http"
import { extname, join, normalize, resolve } from "node:path"
import { fileURLToPath } from "node:url"

import { muteWebAudio } from "../test/silence.mjs"
import { isolation, policy } from "./headers.ts"

// Checks are never heard: every page served here first loads a script that
// mutes its Web Audio, which also holds for the simulators, where the test
// scripts cannot reach. A file of its own, for the content policy.
const SILENCE = "/__silence.js"
const silence = `(${muteWebAudio.toString()})()\n`

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".wasm": "application/wasm",
}

function headers(type) {
  return { "content-type": type, ...isolation, ...policy }
}

export function serve(dir = "dist", host = "127.0.0.1") {
  const root = resolve(dir)
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(
      new URL(req.url ?? "/", "http://x").pathname
    )
    if (path === SILENCE) {
      res.writeHead(200, headers(TYPES[".js"])).end(silence)
      return
    }
    let file = normalize(join(root, path))
    if (!file.startsWith(root)) {
      res.writeHead(403).end()
      return
    }
    try {
      if ((await stat(file)).isDirectory()) {
        file = join(file, "index.html")
      }
      let body = await readFile(file)
      if (extname(file) === ".html") {
        body = Buffer.from(
          body
            .toString()
            .replace("<head>", `<head><script src="${SILENCE}"></script>`)
        )
      }
      res
        .writeHead(
          200,
          headers(TYPES[extname(file)] ?? "application/octet-stream")
        )
        .end(body)
    } catch {
      res.writeHead(404, { "content-type": "text/plain" }).end("Not found\n")
    }
  })
  return new Promise((done) =>
    server.listen(0, host, () =>
      done({
        url: `http://${host === "0.0.0.0" ? "localhost" : host}:${server.address().port}`,
        close: () => server.close(),
      })
    )
  )
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log((await serve(process.argv[2])).url)
}
