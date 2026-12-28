import { knipConfig } from "#configs/knip.base.ts"

const config = knipConfig({
  // Ignore `pi` because it's a system binary that no package here provides.
  ignoreBinaries: ["pi"],
  // Knip doesn't read commands run with bask's `sh`, which is the only place this repo runs its own bins and `markdown-toc`.
  ignoreDependencies: ["@adamhl8/configs", "markdown-toc"],
})

export default config
