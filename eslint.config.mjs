import { defineConfig } from 'eslint/config'
import tseslint from '@electron-toolkit/eslint-config-ts'
import eslintConfigPrettier from '@electron-toolkit/eslint-config-prettier'
import eslintPluginReact from 'eslint-plugin-react'
import eslintPluginReactHooks from 'eslint-plugin-react-hooks'
import eslintPluginReactRefresh from 'eslint-plugin-react-refresh'

const USES_CLIPBOARD = /\bclipboard\b|(?:Meta|ControlOrMeta)\+[cvx]\b/

/** The macOS clipboard is shared, so a test that touches it must be tagged to run alone. */
const clipboardTag = {
  meta: {
    type: 'problem',
    messages: {
      untagged:
        "This test uses the clipboard: pass { tag: '@clipboard' } so it runs in the serial clipboard project."
    }
  },
  create(context) {
    return {
      CallExpression(node) {
        const callee = node.callee.type === 'MemberExpression' ? node.callee.object : node.callee
        if (callee.type !== 'Identifier' || callee.name !== 'test') return
        if (node.callee.type === 'MemberExpression' && node.callee.property.name === 'describe')
          return
        const body = node.arguments.at(-1)
        if (!body || !body.type.endsWith('FunctionExpression')) return
        if (!USES_CLIPBOARD.test(context.sourceCode.getText(body))) return
        const tagged = node.arguments.some(
          (arg) =>
            arg.type === 'ObjectExpression' && /@clipboard/.test(context.sourceCode.getText(arg))
        )
        if (!tagged) context.report({ node, messageId: 'untagged' })
      }
    }
  }
}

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
    rules: {
      'react-hooks/rules-of-hooks': 'off',
      'no-empty-pattern': 'off'
    }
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
    files: ['e2e/**/*.spec.ts'],
    plugins: { nobi: { rules: { 'clipboard-tag': clipboardTag } } },
    rules: { 'nobi/clipboard-tag': 'error' }
  },
  eslintConfigPrettier
)
