import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      // Every source file, even one no test imports: otherwise an untested file is invisible.
      include: ['src/**/*.ts'],
      // Exercised by the contract test only, which needs Postgres: left out so the floors hold
      // with or without a database (a cloud session has none).
      exclude: ['src/test-database.ts'],
      // text: CI log · cobertura: patch gate (scripts/patch-coverage.mjs) · json-summary: totals
      reporter: ['text', 'json-summary', 'cobertura'],
      reportsDirectory: './coverage',
      // Ratchet: `pnpm check` raises these floors when coverage improves (rounded down to the
      // integer, so a tiny difference between machines never fails CI). Commit the new values.
      // Never lower them by hand: a drop below a floor fails CI.
      thresholds: {
        autoUpdate: (newThreshold) => Math.floor(newThreshold),
        lines: 100,
        functions: 100,
        branches: 100,
        statements: 100,
      },
    },
  },
})
