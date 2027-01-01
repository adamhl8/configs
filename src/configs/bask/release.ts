import { $ } from "bun"
import { escapeRegExp, partition } from "es-toolkit"

import { listPackageDirs, ROOT_DIR } from "#utils/monorepo.ts"
import type { PackageJson } from "#utils/package-json.ts"
import { readPackageJson } from "#utils/package-json.ts"
import { configFilePath } from "#utils/paths.ts"

interface Release {
  dir: string
  /** Options for `release-it` that override the project's config. */
  releaseItArgs: string[]
  /** Environment variables for `release-it`. */
  releaseItEnv: Record<string, string>
}

interface PackageToRelease {
  name: string
  dir: string
  tagPattern: string
  includePaths: string[]
}

/**
 * Gets the paths of the package and of the private packages it depends on, directly or through another one. A private
 * package has no changelog, so its changes belong in the changelog of the packages that use it.
 */
const getIncludePaths = (packageJson: PackageJson, privatePackages: PackageJson[]): string[] => {
  const { dir, dependencies } = packageJson
  const [included, others] = partition(privatePackages, ({ name }) => dependencies.has(name))
  // Pass on only the others, because two private packages can depend on each other.
  return [`${dir}/**`, ...included.flatMap((privatePackage) => getIncludePaths(privatePackage, others))]
}

const hasSomethingToRelease = async (packageToRelease: PackageToRelease) => {
  const { tagPattern, includePaths } = packageToRelease
  const config = configFilePath("cliff.base.toml")
  const pathArgs = includePaths.flatMap((includePath) => ["--include-path", includePath])
  const output =
    await $`git-cliff --offline --config ${config} --tag-pattern ${tagPattern} ${pathArgs} --unreleased --context`.quiet()
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion - trust the shape that `git-cliff --context` prints
  const releases = output.json() as { commits: unknown[] }[]
  // git-cliff leaves out commits without a type, so it prints no releases for a new package that only has those.
  const isFirstRelease = releases.length === 0
  return isFirstRelease || releases.some(({ commits }) => commits.length > 0)
}

const toRelease = (packageToRelease: PackageToRelease): Release => {
  const { name, dir, tagPattern, includePaths } = packageToRelease
  const pluginOption = "--plugins.release-it-git-cliff"
  const releaseItArgs = [
    `--git.tagName=${name}@\${version}`,
    `${pluginOption}.tagPattern=${tagPattern}`,
    ...includePaths.map((includePath) => `${pluginOption}.includePaths=${includePath}`),
  ]
  // Set the tag for a package's first release, because git-cliff's default has no name and doesn't match `tagPattern`.
  const releaseItEnv = { GIT_CLIFF__BUMP__INITIAL_TAG: `${name}@0.1.0` }
  return { dir, releaseItArgs, releaseItEnv }
}

/**
 * Works out what to release: the named packages, or the root without names. Throws when a package isn't public or has
 * nothing to release.
 */
export const resolveReleases = async (names: string[]): Promise<Release[]> => {
  // Pass no options for the root, so it uses the project's own config.
  if (names.length === 0) return [{ dir: ROOT_DIR, releaseItArgs: [], releaseItEnv: {} }]

  const packageDirs = listPackageDirs().filter((dir) => dir !== ROOT_DIR)
  const packages = packageDirs.map((dir) => readPackageJson(dir))
  const [privatePackages, publicPackages] = partition(packages, ({ isPrivate }) => isPrivate)

  const namedPackages = Array.from(new Set(names), (name) => {
    const namedPackage = publicPackages.find((publicPackage) => publicPackage.name === name)
    if (namedPackage) return namedPackage
    const publicNames = publicPackages.map((publicPackage) => publicPackage.name).join(", ")
    throw new Error(`Can't release '${name}'. Releasable packages: ${publicNames || "none"}`)
  })

  const packagesToRelease = namedPackages.map((namedPackage) => ({
    name: namedPackage.name,
    dir: namedPackage.dir,
    tagPattern: `^${escapeRegExp(namedPackage.name)}@`,
    includePaths: getIncludePaths(namedPackage, privatePackages),
  }))

  for (const packageToRelease of packagesToRelease) {
    // oxlint-disable-next-line no-await-in-loop - stop at the first package that has nothing to release
    const isReleasable = await hasSomethingToRelease(packageToRelease)
    if (!isReleasable) throw new Error(`'${packageToRelease.name}' has nothing to release.`)
  }

  return packagesToRelease.map(toRelease)
}
