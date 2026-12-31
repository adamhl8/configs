import { readFileSync } from "node:fs"
import path from "node:path"
import process from "node:process"

import { isPlainObject } from "es-toolkit/predicate"
import { difference, findMinimumForRange, tryParseRange } from "verkit"

import { listPackageDirs } from "#utils/monorepo.ts"

const DEPENDENCY_FIELDS = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"] as const

/** Dependency ranges by `<field> <name>`. */
type DependencyRanges = ReadonlyMap<string, string>

const readDependencyRanges = (dir: string): DependencyRanges => {
  const packageJson: unknown = JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8"))
  const fields = isPlainObject(packageJson) ? packageJson : {}

  const ranges = new Map<string, string>()
  for (const field of DEPENDENCY_FIELDS) {
    const dependencies: unknown = fields[field]
    if (!isPlainObject(dependencies)) continue
    for (const [name, range] of Object.entries(dependencies))
      if (typeof range === "string") ranges.set(`${field} ${name}`, range)
  }
  return ranges
}

/** Returns the lowest version a range allows, or nothing for a missing or non-semver range like `workspace:*`. */
const lowestVersion = (range: string | undefined) => {
  const parsedRange = range === undefined ? undefined : tryParseRange(range)
  return parsedRange ? findMinimumForRange(parsedRange) : undefined
}

/** Checks whether a range change only bumps the patch version of a 1.0+ package. */
const isPatchOnlyChange = (oldRange: string | undefined, newRange: string | undefined) => {
  const oldVersion = lowestVersion(oldRange)
  const newVersion = lowestVersion(newRange)
  if (!oldVersion || !newVersion) return false
  // Keep 0.x patch bumps because a 0.x patch release can add features or break things.
  return oldVersion.major > 0 && difference(oldVersion, newVersion) === "patch"
}

/** Lists each range that changed by more than a patch as `<field> <name>: <old> -> <new>`. */
const listRangeChanges = (before: DependencyRanges, after: DependencyRanges) => {
  const keys = new Set([...before.keys(), ...after.keys()])
  return [...keys]
    .filter((key) => before.get(key) !== after.get(key) && !isPatchOnlyChange(before.get(key), after.get(key)))
    .map((key) => `${key}: ${before.get(key) ?? "(none)"} -> ${after.get(key) ?? "(none)"}`)
}

/** The dependency ranges of the root and every package in a monorepo, by folder. */
type ProjectRanges = ReadonlyMap<string, DependencyRanges>

export const readProjectRanges = (): ProjectRanges =>
  new Map(listPackageDirs().map((dir) => [dir, readDependencyRanges(dir)]))

/** Lists the project's range changes, each once. In a monorepo, each one ends with the folders it applies to. */
export const listProjectChanges = (before: ProjectRanges, after: ProjectRanges) => {
  const dirChanges = [...after].flatMap(([dir, ranges]) => {
    const location = path.relative(process.cwd(), dir) || "root"
    return listRangeChanges(before.get(dir) ?? new Map(), ranges).map((change) => ({ location, change }))
  })

  const isMonorepo = after.size > 1
  return Array.from(
    Map.groupBy(dirChanges, ({ change }) => change),
    ([change, group]) => {
      const locations = group.map(({ location }) => location).join(", ")
      return isMonorepo ? `${change} (${locations})` : change
    },
  )
}
