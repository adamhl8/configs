import path from "node:path"

import { globFiles } from "#utils/glob-files.ts"
import { readPackageJson } from "#utils/package-json.ts"

/** The root's folder in `listPackageDirs()`. */
export const ROOT_DIR = "."

/** Lists the folders of the root and of every package in a monorepo, relative to the root. */
export const listPackageDirs = () => {
  const { workspaces } = readPackageJson()
  const packageJsonFiles = globFiles(workspaces.map((pattern) => path.join(pattern, "package.json")))
  const packageDirs = packageJsonFiles.map((file) => path.dirname(file))
  // Use a `Set`, because a pattern like `**` matches the root too.
  return [...new Set([ROOT_DIR, ...packageDirs])]
}
