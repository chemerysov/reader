// The headers the app is served with, from its block in
// infrastructure/proxy/Caddyfile.eu1; change both.

// Cross-origin isolation lets the speech model run on several processor
// threads when the browser has no WebGPU.
export const isolation = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
}

// Its own files only, no inline code. WebAssembly needs compiling, and the
// worker downloads the model from Hugging Face, which hands the files on to
// its storage under hf.co.
export const policy = {
  "Content-Security-Policy":
    "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self' https://huggingface.co https://*.hf.co; style-src 'self'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'",
}
