import type { Rolldown, TsdownPlugin } from "tsdown"

type FileNames = Rolldown.OutputOptions["entryFileNames"]

// Rolldown's defaults for `entryFileNames` and `chunkFileNames`.
const DEFAULT_ENTRY_FILE_NAMES = "[name].js"
const DEFAULT_CHUNK_FILE_NAMES = "[name]-[hash].js"

const toVendorPath = (name: string) =>
  name
    .split("/")
    .map((segment) => (segment === "node_modules" ? "vendor" : segment))
    .join("/")

/** Wraps a file names option so that `[name]` has its `node_modules` segments renamed. */
const wrapFileNames = (fileNames: FileNames, defaultFileNames: string) => (chunk: Rolldown.PreRenderedChunk) => {
  const pattern = typeof fileNames === "function" ? fileNames(chunk) : (fileNames ?? defaultFileNames)
  return pattern.replaceAll("[name]", toVendorPath(chunk.name))
}

/**
 * Moves bundled dependencies from `node_modules` to `vendor` in unbundle mode, where each module keeps its source path.
 * `bun pm pack` drops every `node_modules` dir, even one that `files` lists. Renaming in the file names keeps
 * rolldown's default `sanitizeFileName`, which a custom one would replace.
 */
export const vendorBundledDependencies: TsdownPlugin = {
  name: "vendor-bundled-dependencies",
  outputOptions(options) {
    if (!options.preserveModules) return
    const { entryFileNames, chunkFileNames } = options
    return {
      ...options,
      entryFileNames: wrapFileNames(entryFileNames, DEFAULT_ENTRY_FILE_NAMES),
      chunkFileNames: wrapFileNames(chunkFileNames, DEFAULT_CHUNK_FILE_NAMES),
    }
  },
}
