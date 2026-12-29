import { defineConfig } from "drizzle-kit"

export default defineConfig({ dialect: "sqlite", schema: "./Tables/T.ts", out: "./Database/migrations" })
