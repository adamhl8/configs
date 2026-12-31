import { fileURLToPath } from "node:url"

/** Returns the absolute path of a file in this package's `configs` folder. */
export const configFilePath = (name: string) => fileURLToPath(new URL(`../configs/${name}`, import.meta.url))

/** Returns the absolute path of a package's entry file, resolved from this package's dependencies. */
export const resolvePackagePath = (specifier: string) => fileURLToPath(import.meta.resolve(specifier))
