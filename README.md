# reader.chemerysov.dev

Reads text aloud in the browser, at https://reader.chemerysov.dev.

The voice is Kokoro-82M, a speech model that runs in the browser, so the text never leaves the device. The first reading downloads the model from Hugging Face (326 MB with WebGPU, 93 MB without), and the browser keeps it.

## Development

Requires pnpm 12, which runs the Node.js and pnpm versions `package.json` names, downloading them if needed.

    pnpm install
    pnpm dev

The app runs at http://localhost:8011.

## Use of AI

Development of this repository is assisted by Claude, an AI model developed by Anthropic. Commits containing AI-generated code or text end with an `Assisted-by` trailer.

## License

Copyright (C) 2026 Andrii Chemerysov

Licensed under the GNU General Public License, version 3 or (at your option) any later version. See [LICENSE](LICENSE).
