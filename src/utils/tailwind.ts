import { readFileSync } from "node:fs"

import { globFiles } from "#utils/glob-files.ts"
import { readPackageJson } from "#utils/package-json.ts"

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
