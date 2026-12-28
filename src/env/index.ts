import process from "node:process"

import type { arkenv } from "@arkenv/core"
import { formatIssues } from "@arkenv/core/issues"
import safeArkenv from "@arkenv/core/safe"

export const parseEnv = ((...[def, config]: Parameters<typeof safeArkenv>) => {
  const result = safeArkenv(def, { emptyAsUndefined: true, ...config })
  if (!result.success) {
    console.error(formatIssues(result.issues))
    process.exit(1)
  }
  return result.data
}) as typeof arkenv

export { requireWhen } from "#env/require-when.ts"
