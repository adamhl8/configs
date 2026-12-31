import { existsSync } from "node:fs"
import path from "node:path"
import process from "node:process"

import { globFiles } from "#utils/glob-files.ts"
import { readPackageJson } from "#utils/package-json.ts"

/** Finds the root of the repo that the package in `packageDir` is in. In a normal repo, that's `packageDir` itself. */
export const findRepoRoot = (packageDir: string) => {
  const { root: filesystemRoot } = path.parse(packageDir)

  let dir = packageDir
  while (dir !== filesystemRoot) {
    const { workspaces } = readPackageJson(dir)
    if (workspaces.length > 0) return dir
    // Stop at the git root, because a separate repo can be inside a monorepo's folder.
    if (existsSync(path.join(dir, ".git"))) return packageDir
    dir = path.dirname(dir)
  }

  return packageDir
}

/** Lists the absolute paths of the repo's root and of every package in a monorepo. */
export const listPackageDirs = () => {
  const root = findRepoRoot(process.cwd())
  const { workspaces } = readPackageJson(root)
  const packageJsonPatterns = workspaces.map((pattern) => path.join(pattern, "package.json"))
  const packageDirs = globFiles(packageJsonPatterns, root).map((file) => path.dirname(path.join(root, file)))
  // Use a `Set`, because a pattern like `**` matches the root too.
  return [...new Set([root, ...packageDirs])]
}
