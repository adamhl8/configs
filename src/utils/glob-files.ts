import { globSync } from "node:fs"
import path from "node:path"
import process from "node:process"

export const globFiles = (patterns: string[], cwd = process.cwd()) =>
  globSync(patterns, {
    cwd,
    exclude: (filePath) => ["node_modules", ".git"].includes(path.basename(filePath)),
  }).toSorted()
