const FS_WRITES = new Set([
  'appendFile',
  'copyFile',
  'cp',
  'link',
  'mkdir',
  'rename',
  'rm',
  'symlink',
  'unlink',
  'utimes',
  'writeFile'
])

const calleeName = (callee) =>
  callee.type === 'Identifier'
    ? callee.name
    : callee.type === 'MemberExpression' && !callee.computed
      ? callee.property.name
      : undefined

const seedBeforeLaunch = {
  meta: {
    type: 'problem',
    messages: {
      seed: 'Seed pages with nbWith({ files }) from e2e/fixtures.ts instead: writing workspace files and then calling relaunch() launches the app twice, and a file changed under a second before a scan joins the sidebar a second later. Keep relaunch() for tests of what survives a restart.'
    },
    schema: []
  },
  create(context) {
    const { sourceCode } = context
    const writes = []

    const touchesWorkspace = (node, seen = new Set()) => {
      if (!node || seen.has(node)) return false
      seen.add(node)
      if (/workspace/i.test(sourceCode.getText(node))) return true
      if (node.type !== 'Identifier') return false
      const variable = sourceCode
        .getScope(node)
        .references.find((ref) => ref.identifier === node)?.resolved
      return Boolean(
        variable?.defs.some((def) => def.node.init && touchesWorkspace(def.node.init, seen))
      )
    }

    const enclosingFunction = (node) => {
      for (let n = node.parent; n; n = n.parent) {
        if (n.type.includes('Function')) return n
      }
      return undefined
    }

    const within = (inner, outer) =>
      inner.range[0] >= outer.range[0] && inner.range[1] <= outer.range[1]

    return {
      CallExpression(node) {
        const name = calleeName(node.callee)
        if (FS_WRITES.has(name) && node.arguments.some((arg) => touchesWorkspace(arg))) {
          writes.push(node)
          return
        }
        if (name !== 'relaunch' || node.callee.type !== 'MemberExpression') return
        const fn = enclosingFunction(node)
        const earlier = writes.find((w) => w.range[0] < node.range[0] && fn && within(w, fn))
        if (earlier) context.report({ node, messageId: 'seed' })
      }
    }
  }
}

export default {
  rules: { 'seed-before-launch': seedBeforeLaunch }
}
