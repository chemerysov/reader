# reader

Reads text aloud in the browser.

Under development.

## Development

Requires pnpm 12, which runs the Node.js and pnpm versions `package.json` names, downloading them if needed.

    pnpm install
    pnpm dev

The app runs at http://localhost:8011. On first use it downloads the Kokoro speech model from Hugging Face (326 MB with WebGPU, 88 MB without) and keeps it in the browser's cache.

## Use of AI

Development of this repository is assisted by Claude, an AI model developed by Anthropic. Commits containing AI-generated code or text end with an `Assisted-by` trailer.

## License

Copyright (C) 2026 Andrii Chemerysov

Licensed under the GNU General Public License, version 3 or (at your option) any later version. See [LICENSE](LICENSE).
