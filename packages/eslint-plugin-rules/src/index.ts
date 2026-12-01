import type { ConfigObject, Plugin, RuleDefinition } from '@eslint/core'

import { denyParentIndexFileImportRule } from './rules/deny-parent-index-file-import.js'
import { importDenyListRule } from './rules/import-denylist.js'
import { noSpreadArrayMathRule } from './rules/no-spread-array-math.js'
import { prefixBuiltinModuleImportRule } from './rules/prefix-builtin-module-import.js'

const DEFAULT_RULE_NS = `@shiftcode`

const meta = { name: '@shiftcode/eslint-plugin-rules' } satisfies Plugin['meta']

const rules: Record<string, RuleDefinition> = {
  'deny-parent-index-file-import': denyParentIndexFileImportRule,
  'no-spread-array-math': noSpreadArrayMathRule,
  'prefix-builtin-module-import': prefixBuiltinModuleImportRule,
  'import-denylist': importDenyListRule,
} as Record<string, any>

const configs = {
  recommended: {
    name: 'recommended',
    plugins: {
      [DEFAULT_RULE_NS]: { meta, rules },
    },
    rules: {
      [`${DEFAULT_RULE_NS}/deny-parent-index-file-import`]: 'error',
      [`${DEFAULT_RULE_NS}/prefix-builtin-module-import`]: 'error',
    },
  },
} satisfies Record<string, ConfigObject>

export default {
  meta,
  rules,
  configs,
}
