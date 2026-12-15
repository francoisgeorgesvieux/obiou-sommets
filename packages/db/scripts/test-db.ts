// A throwaway database with the Directus tables, the public views and the synthetic content:
// for the end-to-end tests of the site and for local work on the pages without Directus.
//
//   pnpm --filter @obiou/db test-db postgres://postgres:test@localhost:5440/postgres [obiou_e2e]
//
// Prints the URL of the new database, to use as NUXT_DATABASE_URL.
import { createTestDatabase } from '../src/index.ts'

const [adminUrl, name = 'obiou_e2e'] = process.argv.slice(2)
if (!adminUrl) {
  console.error('usage: test-db <admin-url> [database-name]')
  process.exit(2)
}
console.log(await createTestDatabase(adminUrl, name))
