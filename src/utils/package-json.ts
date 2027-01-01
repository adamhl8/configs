import { existsSync, readFileSync } from "node:fs"
import path from "node:path"

import { isPlainObject } from "es-toolkit/predicate"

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
 * Reads the fields that the configs and tasks need from the `package.json` in `dir`. `dependencies` merges the regular,
 * dev, and peer dependency names. `publishesTypes` is true when the `package.json` declares types. `workspaces` holds a
 * monorepo's package patterns, and is empty in a normal repo.
 */
export const readPackageJson = (dir = ".") => {
  const file = path.join(dir, "package.json")
  // Read a missing file as an empty one, because oxlint and oxfmt can load their config from a subfolder.
  const packageJson: unknown = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {}
  const fields = isPlainObject(packageJson) ? packageJson : {}

  const name = typeof fields["name"] === "string" ? fields["name"] : ""
  const isPrivate = fields["private"] === true
  const dependencyFields = ["dependencies", "devDependencies", "peerDependencies"]
  const dependencies = new Set(dependencyFields.flatMap((field) => keysOf(fields[field])))
  const engines = new Set(keysOf(fields["engines"]))
  const publishesTypes = "types" in fields || "typings" in fields || exportsDeclareTypes(fields["exports"])
  const workspaces = stringsOf(fields["workspaces"])

  return { name, dir, isPrivate, dependencies, engines, publishesTypes, workspaces }
}

export type PackageJson = ReturnType<typeof readPackageJson>
