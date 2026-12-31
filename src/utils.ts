import { existsSync, globSync, readFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

import { isPlainObject } from "es-toolkit/predicate"

// Check both folders because a bin bundles this file into `<bin>/index`, one level below `configs`.
const CONFIG_DIRS = ["./configs/", "../configs/"] as const

/** Returns the absolute path of a file in this package's `configs` folder. */
export const configFilePath = (name: string) => {
  const filePaths = CONFIG_DIRS.map((dir) => fileURLToPath(new URL(`${dir}${name}`, import.meta.url)))
  const filePath = filePaths.find((candidate) => existsSync(candidate))
  if (!filePath) throw new Error(`Couldn't find config file "${name}" in:\n${filePaths.join("\n")}`)
  return filePath
}

/** Returns the absolute path of a package's entry file, resolved from this package's dependencies. */
export const resolvePackagePath = (specifier: string) => fileURLToPath(import.meta.resolve(specifier))

const keysOf = (value: unknown) => (isPlainObject(value) ? Object.keys(value) : [])

const stringsOf = (value: unknown) =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []

const DECLARATION_FILE = /\.d\.[cm]?ts$/v

/** Checks an `exports` value, at any depth, for a `types` condition or a path to a declaration file. */
const exportsDeclareTypes = (value: unknown): boolean => {
  if (typeof value === "string") return DECLARATION_FILE.test(value)
  if (Array.isArray(value)) return value.some(exportsDeclareTypes)
  if (!isPlainObject(value)) return false
  return "types" in value || Object.values(value).some(exportsDeclareTypes)
}

/**
 * Reads the fields that the base configs branch on from the `package.json` in `dir`. `dependencies` merges the regular,
 * dev, and peer dependency names. `publishesTypes` is true when the `package.json` declares types. `workspaces` holds a
 * monorepo's package patterns, and is empty in a normal repo.
 */
export const readPackageJson = (dir = ".") => {
  const file = path.join(dir, "package.json")
  const packageJson: unknown = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {}
  const fields = isPlainObject(packageJson) ? packageJson : {}

  const dependencyFields = ["dependencies", "devDependencies", "peerDependencies"]
  const dependencies = new Set(dependencyFields.flatMap((field) => keysOf(fields[field])))
  const engines = new Set(keysOf(fields["engines"]))
  const publishesTypes = "types" in fields || "typings" in fields || exportsDeclareTypes(fields["exports"])
  const workspaces = stringsOf(fields["workspaces"])

  return { dependencies, engines, publishesTypes, workspaces }
}

const globFiles = (patterns: string[]) =>
  globSync(patterns, {
    exclude: (filePath) => ["node_modules", ".git"].includes(path.basename(filePath)),
  }).toSorted()

/** Lists the folders of the root and of every package in a monorepo, relative to the root. The root is `"."`. */
export const listPackageDirs = () => {
  const { workspaces } = readPackageJson()
  const packageJsonFiles = globFiles(workspaces.map((pattern) => path.join(pattern, "package.json")))
  // Use a `Set`, because a pattern like `**` matches the root too.
  return [...new Set([".", ...packageJsonFiles.map((file) => path.dirname(file))])]
}

// Match entry stylesheets the same way `@tailwindcss/language-server` does.
const TAILWIND_IMPORT = /@import\s*["']tailwindcss(?:\/[^"']+)?["']/v

/**
 * Returns the project's Tailwind stylesheet relative to the project root, or `false` when the project doesn't use
 * Tailwind. The stylesheet is the first CSS file, in sorted order, that imports `tailwindcss`.
 */
export const resolveProjectTailwind = () => {
  const { dependencies } = readPackageJson()
  if (!dependencies.has("tailwindcss")) return false

  const stylesheets = globFiles(["**/*.{css,scss,sass,less,pcss}"])
  return stylesheets.find((file) => TAILWIND_IMPORT.test(readFileSync(file, "utf8"))) ?? false
}
