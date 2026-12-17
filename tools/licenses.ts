// Writes licenses.txt into the build: the code from other projects that the
// page and the speech worker include, each with its licence, and this app's own
// licence last. The packages come from what the bundles hold, so the list
// follows the code. A package that ships no licence text gets one from
// ./licenses/<package>/; the build stops when neither has one.
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs"
import { join, resolve } from "node:path"
import type { Plugin, Rolldown } from "vite"

const LICENCE_FILE = /^(licen[cs]e|copying|notice)/i

/** The directory of the package a bundled file belongs to, if any. */
function packageRoot(file: string): string | null {
  const path = file.replace(/^\0/, "").replace(/\?.*$/, "")
  const at = path.lastIndexOf("/node_modules/")
  if (at === -1) {
    return null
  }
  const start = at + "/node_modules/".length
  const parts = path.slice(start).split("/")
  const depth = parts[0]?.startsWith("@") ? 2 : 1
  return path.slice(0, start) + parts.slice(0, depth).join("/")
}

/**
 * The package of a helper Vite or Rolldown writes into the bundle, such as
 * Rolldown's runtime or Vite's module preload polyfill.
 */
function helper(id: string, root: string): string | null {
  const name = /^\0(vite|rolldown)\//.exec(id)?.[1]
  if (name === undefined) {
    return null
  }
  const vite = realpathSync(join(root, "node_modules", "vite"))
  // pnpm puts Vite's dependencies beside it.
  return name === "vite" ? vite : realpathSync(join(vite, "..", name))
}

/**
 * Packages compiled into a bundled file of another package, which the bundle
 * cannot see: named by webpack's module markers, or by the file's source map.
 */
function compiledIn(file: string): string[] {
  const path = file.replace(/^\0/, "").replace(/\?.*$/, "")
  if (!existsSync(path)) {
    return []
  }
  const names = new Set<string>()
  const code = readFileSync(path, "utf8")
  for (const [, name = ""] of code.matchAll(
    /!\*\*\* \.\/node_modules\/((?:@[^/]+\/)?[^/]+)\//g
  )) {
    names.add(name)
  }
  if (existsSync(`${path}.map`)) {
    const map: unknown = JSON.parse(readFileSync(`${path}.map`, "utf8"))
    const sources =
      typeof map === "object" &&
      map !== null &&
      "sources" in map &&
      Array.isArray(map.sources)
        ? map.sources
        : []
    for (const source of sources) {
      const match =
        typeof source === "string"
          ? /node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(source)
          : null
      if (match?.[1] !== undefined) {
        names.add(match[1])
      }
    }
  }
  // pnpm puts a package's dependencies beside it.
  const modules = path.slice(0, path.lastIndexOf("/node_modules/") + 14)
  return [...names].map((name) => {
    const dir = join(modules, name)
    if (!existsSync(dir)) {
      throw new Error(`${name}, compiled into ${path}, is not installed.`)
    }
    return realpathSync(dir)
  })
}

/** Packages a stylesheet of the app imports, which Tailwind inlines. */
function cssImports(file: string, root: string): string[] {
  const css = readFileSync(file, "utf8")
  return [...css.matchAll(/@import\s+["']([^"'./][^"']*)["']/g)].flatMap(
    ([, specifier = ""]) => {
      const parts = specifier.split("/")
      const name = parts.slice(0, specifier.startsWith("@") ? 2 : 1).join("/")
      const dir = join(root, "node_modules", name)
      return existsSync(dir) ? [realpathSync(dir)] : []
    }
  )
}

type PackageJson = {
  name: string
  version: string
  license?: string
  homepage?: string
  repository?: string | { url?: string }
}

function readPackage(dir: string): PackageJson {
  const value: unknown = JSON.parse(
    readFileSync(join(dir, "package.json"), "utf8")
  )
  if (
    typeof value !== "object" ||
    value === null ||
    !("name" in value) ||
    typeof value.name !== "string" ||
    !("version" in value) ||
    typeof value.version !== "string"
  ) {
    throw new Error(`${dir}/package.json names no package.`)
  }
  const field = (key: string): unknown =>
    key in value ? (value as Record<string, unknown>)[key] : undefined
  const license = field("license")
  const homepage = field("homepage")
  const repository = field("repository")
  return {
    name: value.name,
    version: value.version,
    ...(typeof license === "string" && { license }),
    ...(typeof homepage === "string" && { homepage }),
    ...(typeof repository === "string" && { repository }),
    ...(typeof repository === "object" &&
      repository !== null &&
      "url" in repository &&
      typeof repository.url === "string" && {
        repository: { url: repository.url },
      }),
  }
}

function describe(dir: string, root: string): string {
  const pkg = readPackage(dir)
  const own = readdirSync(dir)
    .filter((name) => LICENCE_FILE.test(name))
    .map((name) => join(dir, name))
  const supplied = join(root, "licenses", pkg.name)
  const added = existsSync(supplied)
    ? readdirSync(supplied).map((name) => join(supplied, name))
    : []
  const texts = [...own, ...added]
  if (texts.length === 0) {
    throw new Error(
      `${pkg.name} ships no licence text; add it to ./licenses/${pkg.name}/.`
    )
  }
  const repository =
    typeof pkg.repository === "string" ? pkg.repository : pkg.repository?.url
  const where = (repository ?? pkg.homepage ?? "")
    .replace(/^git\+/, "")
    .replace(/\.git$/, "")
  const heading = [
    `${pkg.name} ${pkg.version}${pkg.license ? `, ${pkg.license}` : ""}`,
    where,
  ]
    .filter((line) => line !== "")
    .join("\n")
  return [
    heading,
    ...texts.map((file) => readFileSync(file, "utf8").trim()),
  ].join("\n\n")
}

export function licenses({ source }: { source: string }): {
  page: Plugin
  worker: Plugin
} {
  const root = resolve(".")
  const packages = new Set<string>()

  const collect = (bundle: Rolldown.OutputBundle) => {
    for (const output of Object.values(bundle)) {
      const files =
        output.type === "chunk" ? output.moduleIds : output.originalFileNames
      for (const file of files) {
        const dir = packageRoot(file) ?? helper(file, root)
        if (dir !== null) {
          packages.add(realpathSync(dir))
          for (const inner of compiledIn(file)) {
            packages.add(inner)
          }
        } else if (file.endsWith(".css") && existsSync(file)) {
          for (const imported of cssImports(file, root)) {
            packages.add(imported)
          }
        }
      }
    }
  }

  return {
    // Vite builds the worker before the page's bundle is written, so by then
    // both are collected.
    worker: {
      name: "reader:licenses-worker",
      apply: "build",
      generateBundle(_, bundle) {
        collect(bundle)
      },
    },
    page: {
      name: "reader:licenses",
      apply: "build",
      generateBundle(_, bundle) {
        collect(bundle)
        const sections = [...packages]
          .map((dir) => describe(dir, root))
          .toSorted((a, b) => a.localeCompare(b))
        const listed = new Set(sections.map((section) => section.split(" ")[0]))
        for (const name of readdirSync(join(root, "licenses"))) {
          if (!listed.has(name)) {
            throw new Error(
              `./licenses/${name}/ is for a package the build no longer includes.`
            )
          }
        }
        const rule = "-".repeat(80)
        this.emitFile({
          type: "asset",
          fileName: "licenses.txt",
          source:
            [
              [
                "Reader",
                `Source code: ${source}`,
                "Copyright (C) 2026 Andrii Chemerysov",
                "",
                "Reader is free software under the GNU General Public License, version 3 or",
                "any later version, whose text closes this file. It includes the code from",
                "other projects listed below, each under its own licence.",
              ].join("\n"),
              ...sections,
              readFileSync(join(root, "LICENSE"), "utf8").trim(),
            ].join(`\n\n${rule}\n\n`) + "\n",
        })
      },
    },
  }
}
