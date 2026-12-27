import { defineConfig } from "vitest/config"
import base from "./vitest.config"
export default defineConfig({
  ...base,
  test: {
    ...base.test,
    include: ["test/integration/**/*.integration.ts"],
    testTimeout: 15000,
    hookTimeout: 15000,
    fileParallelism: false,
  },
})
