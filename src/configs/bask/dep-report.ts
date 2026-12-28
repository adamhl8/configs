import { readFileSync } from "node:fs"
import process from "node:process"
import { fileURLToPath } from "node:url"

import bun, { $, randomUUIDv7, which } from "bun"
import { isPlainObject } from "es-toolkit/predicate"
import { difference, findMinimumForRange, tryParseRange } from "verkit"

const DEPENDENCY_FIELDS = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"] as const

/** Reads every dependency range in the project's `package.json`, keyed by `<field> <name>`. */
const readDependencyRanges = () => {
  const packageJson: unknown = JSON.parse(readFileSync("package.json", "utf8"))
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
const listRangeChanges = (before: ReadonlyMap<string, string>, after: ReadonlyMap<string, string>) => {
  const keys = new Set([...before.keys(), ...after.keys()])
  return [...keys]
    .filter((key) => before.get(key) !== after.get(key) && !isPatchOnlyChange(before.get(key), after.get(key)))
    .map((key) => `${key}: ${before.get(key) ?? "(none)"} -> ${after.get(key) ?? "(none)"}`)
}

/** Renders markdown for the terminal, with colors and clickable links when the output supports them. */
const renderMarkdown = (markdown: string) =>
  bun.markdown
    .ansi(markdown, {
      colors: bun.enableANSIColors,
      hyperlinks: bun.enableANSIColors,
      // Leave `columns` undefined when piped so the renderer uses its default width.
      columns: process.stdout.columns,
    })
    .trimEnd()

/**
 * Snapshots the project's dependency ranges and loads the prompt. Returns a function that asks Pi to research the
 * ranges that changed since the snapshot and prints its report. That function skips the report when nothing changed or
 * `pi` isn't installed.
 */
export const prepareDependencyReport = async () => {
  const rangesBefore = readDependencyRanges()
  // Read the prompt now because the reinstall can move this package to a new folder and delete the old one.
  const instructions = await bun.file(fileURLToPath(new URL("dep-report-prompt.md", import.meta.url))).text()

  return async () => {
    const changes = listRangeChanges(rangesBefore, readDependencyRanges())
    if (changes.length === 0) return
    if (!which("pi")) {
      console.log("\nSkipping the dependency report because `pi` isn't installed.")
      return
    }

    console.log("\nAsking Pi to review the dependency changes. This takes a few minutes.")
    const prompt = `${instructions}\n${changes.join("\n")}\n`

    // Choose the session's ID because `pi -p` prints only the report.
    const sessionId = randomUUIDv7()
    // Deny the file tools because the report must not change the project.
    // Deny `subagent` too because a subagent has its own file tools.
    const output =
      await $`pi -p --session-id ${sessionId} --name ${"bump-deps report"} --exclude-tools edit,write,subagent ${prompt}`
        .nothrow()
        .quiet()

    // Report a failure without throwing because the dependencies are already bumped.
    if (output.exitCode !== 0) {
      console.log(`\nThe dependency report failed:\n${output.stderr.toString() || output.stdout.toString()}`)
      return
    }

    // Render the rules on their own so an unclosed code fence in the report can't swallow them.
    const rule = renderMarkdown("---")
    console.log(`\n${rule}\n\n${renderMarkdown(output.text())}\n\n${rule}`)
    console.log(`\nFollow up with: pi --session ${sessionId}`)
  }
}
