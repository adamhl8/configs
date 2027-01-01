import { globSync } from "node:fs"
import path from "node:path"

export const globFiles = (patterns: string[]) =>
  globSync(patterns, {
    exclude: (filePath) => ["node_modules", ".git"].includes(path.basename(filePath)),
  }).toSorted()
