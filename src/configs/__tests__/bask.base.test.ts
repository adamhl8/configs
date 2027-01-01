import { describe, expect, it, setDefaultTimeout } from "bun:test"
import { existsSync } from "node:fs"
import fs from "node:fs/promises"
import path from "node:path"

import bun from "bun"

import { createProject, ROOT } from "#__tests__/create-project.ts"

setDefaultTimeout(60_000)

const README = "# Title\n\n<!-- toc -->\n\n<!-- tocstop -->\n\n## Section\n"
const README_WITH_TOC = "# Title\n\n<!-- toc -->\n\n- [Section](#section)\n\n<!-- tocstop -->\n\n## Section\n"

const LINT_PROJECT = {
  "bask.ts": `export { lint } from "${ROOT}/src/configs/bask.base.ts"\n`,
  "package.json": JSON.stringify({ name: "project", type: "module", knip: { entry: ["bask.ts!", "src/index.ts!"] } }),
  "tsconfig.json": JSON.stringify({
    extends: `${ROOT}/src/configs/tsconfig.base.json`,
    compilerOptions: { types: [] },
    include: ["src"],
  }),
  "src/index.ts": "export {}\n",
  ".gitignore": "ignored/\n",
}

describe("lint", () => {
  it("should update the table of contents in every README", async () => {
    const { dir, run } = await createProject({
      ...LINT_PROJECT,
      "README.md": README,
      "packages/lib/README.md": README,
      "ignored/README.md": README,
      "deleted/README.md": README,
    })
    await run`git init`
    await run`git add --all`
    await run`rm deleted/README.md`
    await run`bask lint`

    const read = async (file: string) => bun.file(path.join(dir, file)).text()

    expect(await read("README.md")).toBe(README_WITH_TOC)
    expect(await read("packages/lib/README.md")).toBe(README_WITH_TOC)
    expect(await read("ignored/README.md")).toBe(README)
  })
})

// A stand-in for the real `npm-check-updates`, which gets the versions from npm.
const FAKE_NPM_CHECK_UPDATES = `#!/bin/sh
sed 's/1.0.0/2.0.0/' package.json > bumped.json && mv bumped.json package.json
`

// A stand-in for the real `pi`, which is a paid service.
// It writes its last argument, the prompt, to a file.
const FAKE_PI = `#!/bin/sh
for prompt; do :; done
echo "$prompt" > prompt.md
`

/** Creates a `package.json` with an optional peer dependency, because `bun install` doesn't download those. */
const createPackageJson = (name: string, dependency: string, fields: object = {}) =>
  JSON.stringify({
    name,
    peerDependencies: { [dependency]: "^1.0.0" },
    peerDependenciesMeta: { [dependency]: { optional: true } },
    ...fields,
  })

const MONOREPO = {
  "package.json": createPackageJson("monorepo", "react", { workspaces: ["packages/*"] }),
  "packages/a/package.json": createPackageJson("a", "hono"),
  "packages/b/package.json": createPackageJson("b", "hono"),
}

const bumpDeps = async (files: Record<string, string>) => {
  const { dir, run } = await createProject({
    "bask.ts": `export { bumpDeps } from "${ROOT}/src/configs/bask.base.ts"\n`,
    // Use a registry that doesn't exist, so nothing can come from npm.
    ".npmrc": "registry=http://127.0.0.1:9/\n",
    // Use the hoisted linker, because the isolated one replaces each `node_modules` by itself.
    "bunfig.toml": '[install]\nlinker = "hoisted"\n',
    "bin/npm-check-updates": FAKE_NPM_CHECK_UPDATES,
    "bin/pi": FAKE_PI,
    ...files,
  })
  await run`chmod +x bin/npm-check-updates bin/pi`
  // Set `HOME`, so `bun install` doesn't read the developer's own settings.
  const { exitCode } = await run`HOME="$PWD" PATH="$PWD/bin:$PATH" bask bump-deps --report`.nothrow()

  const promptFile = bun.file(path.join(dir, "prompt.md"))
  const prompt = (await promptFile.exists()) ? await promptFile.text() : ""
  const changes = prompt.split("## Changed ranges\n").at(1)?.trim().split("\n")
  return { dir, exitCode, changes }
}

describe("bump-deps", () => {
  it("should bump and report the ranges of a normal repo", async () => {
    const { changes } = await bumpDeps({ "package.json": createPackageJson("normal-repo", "react") })

    expect(changes).toStrictEqual(["peerDependencies react: ^1.0.0 -> ^2.0.0"])
  })

  it("should bump the root and every package in a monorepo, and report each change once", async () => {
    const { changes } = await bumpDeps(MONOREPO)

    expect(changes).toStrictEqual([
      "peerDependencies react: ^1.0.0 -> ^2.0.0 (root)",
      "peerDependencies hono: ^1.0.0 -> ^2.0.0 (packages/a, packages/b)",
    ])
  })

  it("should delete the `node_modules` of the root and every package", async () => {
    const { dir } = await bumpDeps({
      ...MONOREPO,
      "node_modules/old/package.json": "{}",
      "packages/a/node_modules/old/package.json": "{}",
    })

    expect(existsSync(path.join(dir, "node_modules/old"))).toBe(false)
    expect(existsSync(path.join(dir, "packages/a/node_modules/old"))).toBe(false)
  })

  it("should delete nothing when a package's bump fails", async () => {
    const { dir, exitCode } = await bumpDeps({
      ...MONOREPO,
      "node_modules/old/package.json": "{}",
      "bin/npm-check-updates": '#!/bin/sh\n[ "$(basename "$PWD")" != a ]\n',
    })

    expect(exitCode).toBe(1)
    expect(existsSync(path.join(dir, "node_modules/old"))).toBe(true)
  })
})

// A shell line that logs the command, the folder it runs in, git-cliff's variables, and its args to `commands.log`.
const LOG_COMMAND =
  'echo "$(basename "$0") in $(basename "$PWD"):" $(env | grep ^GIT_CLIFF_) "$*" >> "$(dirname "$0")/../commands.log"'

const FAKE_GIT_CLIFF = `#!/bin/sh
${LOG_COMMAND}
case "$*" in
  *packages/idle/*) echo '[{ "commits": [] }]' ;;
  *packages/new/*) echo '[]' ;;
  *) echo '[{ "commits": [{ "message": "a fix" }] }]' ;;
esac
`

// Fails in the `broken` package, because the script exits with the result of its last line.
const FAKE_RELEASE_IT = `#!/bin/sh
${LOG_COMMAND}
[ "$(basename "$PWD")" != broken ]
`

const FAKE_GH = `#!/bin/sh
${LOG_COMMAND}
`

// `website` uses `base` only through `common`, and `base` and `common` depend on each other.
const RELEASE_MONOREPO = {
  "package.json": JSON.stringify({ name: "monorepo", private: true, workspaces: ["packages/*"] }),
  "packages/web/package.json": JSON.stringify({
    name: "@scope/website",
    dependencies: { "@scope/backend": "workspace:*" },
    devDependencies: { "@scope/common": "workspace:*", hono: "^4.0.0" },
  }),
  "packages/api/package.json": JSON.stringify({ name: "@scope/backend" }),
  "packages/shared/package.json": JSON.stringify({
    name: "@scope/common",
    private: true,
    dependencies: { "@scope/base": "workspace:*" },
  }),
  "packages/core/package.json": JSON.stringify({
    name: "@scope/base",
    private: true,
    devDependencies: { "@scope/common": "workspace:*" },
  }),
  "packages/unused/package.json": JSON.stringify({ name: "@scope/unused", private: true }),
  "packages/idle/package.json": JSON.stringify({ name: "@scope/idle" }),
  "packages/broken/package.json": JSON.stringify({ name: "@scope/broken" }),
}

const runReleaseTask = async (taskName: string, files: Record<string, string>, names: string[] = []) => {
  const { dir, run } = await createProject({
    "bask.ts": `export { release, releaseRun } from "${ROOT}/src/configs/bask.base.ts"\n`,
    "bin/gh": FAKE_GH,
    "bin/git-cliff": FAKE_GIT_CLIFF,
    "bin/release-it": FAKE_RELEASE_IT,
    ...files,
  })
  await run`chmod +x bin/gh bin/git-cliff bin/release-it`
  const { exitCode, stderr } = await run`PATH="$PWD/bin:$PATH" bask ${taskName} ${names}`.nothrow()

  const logFile = bun.file(path.join(dir, "commands.log"))
  const log = (await logFile.exists()) ? await logFile.text() : ""
  const root = await fs.realpath(dir)
  const commands = log.replaceAll(root, "<root>").replaceAll(path.basename(root), "<root>").split("\n").filter(Boolean)
  return { exitCode, stderr, commands }
}

const CLIFF_CONFIG = path.join(ROOT, "src/configs/cliff.base.toml")

describe("release-run", () => {
  it("should release the root without names", async () => {
    const { commands } = await runReleaseTask("release-run", RELEASE_MONOREPO)

    expect(commands).toStrictEqual(["release-it in <root>: --configDir <root> -VV --ci"])
  })

  it("should check every named package, then release each one once", async () => {
    const { commands } = await runReleaseTask("release-run", RELEASE_MONOREPO, [
      "@scope/website",
      "@scope/backend",
      "@scope/website",
    ])

    expect(commands).toStrictEqual([
      `git-cliff in <root>: --offline --config ${CLIFF_CONFIG} --tag-pattern ^@scope/website@ --include-path packages/web/** --include-path packages/shared/** --include-path packages/core/** --unreleased --context`,
      `git-cliff in <root>: --offline --config ${CLIFF_CONFIG} --tag-pattern ^@scope/backend@ --include-path packages/api/** --unreleased --context`,
      `release-it in web: GIT_CLIFF__BUMP__INITIAL_TAG=@scope/website@0.1.0 --configDir <root> --git.tagName=@scope/website@\${version} --plugins.release-it-git-cliff.tagPattern=^@scope/website@ --plugins.release-it-git-cliff.includePaths=packages/web/** --plugins.release-it-git-cliff.includePaths=packages/shared/** --plugins.release-it-git-cliff.includePaths=packages/core/** -VV --ci`,
      `release-it in api: GIT_CLIFF__BUMP__INITIAL_TAG=@scope/backend@0.1.0 --configDir <root> --git.tagName=@scope/backend@\${version} --plugins.release-it-git-cliff.tagPattern=^@scope/backend@ --plugins.release-it-git-cliff.includePaths=packages/api/** -VV --ci`,
    ])
  })

  it("should match a dot in a package's name only with a dot in its tags", async () => {
    const files = {
      "package.json": JSON.stringify({ workspaces: ["packages/*"] }),
      "packages/web/package.json": JSON.stringify({ name: "web.js" }),
    }
    const { commands } = await runReleaseTask("release-run", files, ["web.js"])
    const [gitCliff, releaseIt] = commands

    expect(gitCliff).toContain(String.raw`--tag-pattern ^web\.js@ `)
    expect(releaseIt).toContain(String.raw`.tagPattern=^web\.js@ `)
  })

  it("should make a package's first release when none of its commits has a type", async () => {
    const files = {
      "package.json": JSON.stringify({ workspaces: ["packages/*"] }),
      "packages/new/package.json": JSON.stringify({ name: "new" }),
    }
    const { commands } = await runReleaseTask("release-run", files, ["new"])

    expect(commands.at(-1)).toStartWith("release-it in new:")
  })

  it("should release nothing when one package has nothing to release", async () => {
    const { exitCode, stderr, commands } = await runReleaseTask("release-run", RELEASE_MONOREPO, [
      "@scope/website",
      "@scope/idle",
    ])

    expect(exitCode).toBe(1)
    expect(stderr).toContain("'@scope/idle' has nothing to release.")
    expect(commands.filter((command) => command.startsWith("release-it"))).toStrictEqual([])
  })

  it("should stop at the first release that fails", async () => {
    const { exitCode, commands } = await runReleaseTask("release-run", RELEASE_MONOREPO, [
      "@scope/broken",
      "@scope/website",
    ])

    expect(exitCode).toBe(1)

    const releases = commands.filter((command) => command.startsWith("release-it"))

    expect(releases).toHaveLength(1)
    expect(releases[0]).toStartWith("release-it in broken:")
  })

  it.each([
    {
      refused: "a private package",
      files: RELEASE_MONOREPO,
      name: "@scope/common",
      message:
        "Can't release '@scope/common'. Releasable packages: @scope/backend, @scope/broken, @scope/idle, @scope/website",
    },
    {
      refused: "a package's folder instead of its name",
      files: RELEASE_MONOREPO,
      name: "web",
      message: "Can't release 'web'.",
    },
    {
      refused: "a name in a normal repo",
      files: { "package.json": "{}" },
      name: "web",
      message: "Can't release 'web'. Releasable packages: none",
    },
  ])("should refuse $refused", async ({ files, name, message }) => {
    const { exitCode, stderr, commands } = await runReleaseTask("release-run", files, [name])

    expect(exitCode).toBe(1)
    expect(stderr).toContain(message)
    expect(commands).toStrictEqual([])
  })
})

describe("release", () => {
  it("should start the workflow without names", async () => {
    const { commands } = await runReleaseTask("release", { "package.json": "{}" })

    expect(commands).toStrictEqual(["gh in <root>: workflow run release.yml"])
  })

  it("should start the workflow with the named packages", async () => {
    const { commands } = await runReleaseTask("release", RELEASE_MONOREPO, ["@scope/website", "@scope/backend"])

    expect(commands.at(-1)).toBe("gh in <root>: workflow run release.yml -f packages=@scope/website @scope/backend")
  })

  it("should not start the workflow for a package that can't be released", async () => {
    const { exitCode, stderr, commands } = await runReleaseTask("release", RELEASE_MONOREPO, ["web"])

    expect(exitCode).toBe(1)
    expect(stderr).toContain("Can't release 'web'.")
    expect(commands).toStrictEqual([])
  })
})
