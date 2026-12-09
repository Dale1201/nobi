import { defineConfig } from 'eslint/config'
import tseslint from '@electron-toolkit/eslint-config-ts'
import eslintConfigPrettier from '@electron-toolkit/eslint-config-prettier'
import eslintPluginReact from 'eslint-plugin-react'
import eslintPluginReactHooks from 'eslint-plugin-react-hooks'
import eslintPluginReactRefresh from 'eslint-plugin-react-refresh'
import nobiE2e from './scripts/eslint/e2e-rules.mjs'

const FIXED_WAIT =
  "Wait for a real signal instead: a web-first assertion such as toBeVisible(), expect.poll(), or waitForFile() from e2e/helpers.ts. A fixed wait is too short on CI's slow runners and too long everywhere else."

export default defineConfig(
  { ignores: ['**/node_modules', '**/dist', '**/out'] },
  tseslint.configs.recommended,
  eslintPluginReact.configs.flat.recommended,
  eslintPluginReact.configs.flat['jsx-runtime'],
  {
    settings: {
      react: {
        version: '19.3'
      }
    }
  },
  {
    files: ['**/*.{ts,tsx}'],
    plugins: {
      'react-hooks': eslintPluginReactHooks,
      'react-refresh': eslintPluginReactRefresh
    },
    rules: {
      ...eslintPluginReactHooks.configs.recommended.rules,
      ...eslintPluginReactRefresh.configs.vite.rules
    }
  },
  {
    rules: {
      // TypeScript already checks props.
      'react/prop-types': 'off'
    }
  },
  {
    // Playwright fixtures use `use()` and empty destructuring by design.
    files: ['e2e/**/*.ts'],
    plugins: { nobi: nobiE2e },
    rules: {
      'react-hooks/rules-of-hooks': 'off',
      'no-empty-pattern': 'off',
      'nobi/seed-before-launch': 'error',
      'no-restricted-syntax': [
        'error',
        { selector: "CallExpression[callee.property.name='waitForTimeout']", message: FIXED_WAIT },
        { selector: "CallExpression[callee.name='setTimeout']", message: FIXED_WAIT }
      ]
    }
  },
  {
    // Plain JavaScript has no return types to write.
    files: ['**/*.mjs'],
    rules: { '@typescript-eslint/explicit-function-return-type': 'off' }
  },
  {
    files: ['e2e/**/*.ts', 'e2e-packaged/**/*.ts'],
    ignores: ['e2e/launch.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@playwright/test',
              importNames: ['_electron'],
              message: 'Launch through launchElectron in e2e/launch.ts so the app runs hidden.'
            }
          ]
        }
      ]
    }
  },
  {
    files: ['src/shared/**/*.ts'],
    ignores: ['src/shared/**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: ['electron', 'fs', 'path', 'os', 'crypto', 'url', 'util', 'zlib'],
          patterns: [
            {
              group: ['node:*'],
              message: 'src/shared also runs in the renderer, which has no Node.'
            }
          ]
        }
      ]
    }
  },
  eslintConfigPrettier
)
