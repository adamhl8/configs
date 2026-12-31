import path from "node:path"

import { partition } from "es-toolkit"

import { findRepoRoot, listPackageDirs } from "#utils/monorepo.ts"
import { readPackageJson } from "#utils/package-json.ts"

interface PrivatePackage {
  name: string
  dir: string
}

const listPrivatePackages = (): PrivatePackage[] =>
  listPackageDirs().flatMap((dir) => {
    const { name, isPrivate } = readPackageJson(dir)
    return isPrivate ? [{ name, dir }] : []
  })

/**
 * Lists the package's folder and the folders of the private packages it depends on, directly or through another one. A
 * private package has no changelog, so its changes belong in the changelog of the packages that use it.
 */
const listIncludedDirs = (packageDir: string, privatePackages: PrivatePackage[]): string[] => {
  const { dependencies } = readPackageJson(packageDir)
  const [included, others] = partition(privatePackages, ({ name }) => dependencies.has(name))
  // Pass on only the others, because two private packages can depend on each other.
  return [packageDir, ...included.flatMap(({ dir }) => listIncludedDirs(dir, others))]
}

/** Returns which tags and commits belong to the package in `packageDir`, an absolute path. */
export const resolveReleaseScope = (packageDir: string) => {
  const root = findRepoRoot(packageDir)

  // Leave `includePaths` empty to count every commit, because any path filter leaves out empty commits.
  if (packageDir === root) return { tagPrefix: "v", tagPattern: undefined, includePaths: [] }

  const tagPrefix = `${path.basename(packageDir)}@`
  const includedDirs = listIncludedDirs(packageDir, listPrivatePackages())
  // Make the paths relative to the root, because git-cliff matches them from there, not from the current folder.
  const includePaths = includedDirs.map((includedDir) => `${path.relative(root, includedDir)}/**`)
  return { tagPrefix, tagPattern: `^${tagPrefix}`, includePaths }
}
