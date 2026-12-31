import path from "node:path"

import bun from "bun"

import { createShell } from "#test-utils/shell.ts"
import { addBinDirs } from "#test-utils/shell/bin-dirs.ts"
import { minimalEnv } from "#test-utils/shell/env.ts"
import { makeTempDir } from "#test-utils/temp-dir.ts"

/** This repo's root. A project's config imports from its `src/`, because `@adamhl8/configs` resolves to the last build. */
export const ROOT = path.resolve(import.meta.dir, "../..")

/** Writes `files` to a new temp dir, and returns the dir and a shell that runs there with this repo's bins. */
export const createProject = async (files: Record<string, string>) => {
  const dir = await makeTempDir()
  await Promise.all(Object.entries(files).map(async ([file, content]) => bun.write(path.join(dir, file), content)))

  // Leave out git's variables, because in a pre-commit hook they can point git commands at this repo.
  const run = createShell({ cwd: dir, env: addBinDirs(ROOT, minimalEnv()) })
  return { dir, run }
}
