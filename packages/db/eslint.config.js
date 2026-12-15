import js from '@eslint/js'
import tseslint from 'typescript-eslint'

export default tseslint.config(js.configs.recommended, ...tseslint.configs.strict, {
  // Query results and fixtures are known to be there: a failed assertion says so clearly enough.
  files: ['test/**/*.ts'],
  rules: { '@typescript-eslint/no-non-null-assertion': 'off' },
})
