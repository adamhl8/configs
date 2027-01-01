import { knipConfig } from "#configs/knip.base.ts"

const config = knipConfig({
  // Ignore the system binaries that no package here provides.
  ignoreBinaries: ["git-cliff", "pi"],
  // Knip doesn't read commands run with bask's `sh`, which is the only place this repo runs its own bins and `markdown-toc`.
  ignoreDependencies: ["@adamhl8/configs", "markdown-toc"],
})

export default config
