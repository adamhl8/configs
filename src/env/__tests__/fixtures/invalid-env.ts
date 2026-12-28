import { parseEnv, requireWhen } from "#env/index.ts"

parseEnv({
  API_URL: "string.url",
  API_TOKEN: "string",
  PORT: requireWhen(false, "number", 3000),
  LOG_LEVEL: requireWhen(false, "'debug' | 'info'", "info"),
})

console.log("parseEnv returned")
