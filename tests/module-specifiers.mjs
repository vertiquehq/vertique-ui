import ts from 'typescript'

/** Module specifiers a built file imports, statically or lazily. */
export function specifiers(source) {
  const found = new Set()
  const file = ts.createSourceFile('bundle.js', source, ts.ScriptTarget.Latest)
  function visit(node) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      if (node.moduleSpecifier) found.add(node.moduleSpecifier.text)
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const target = node.arguments[0]
      if (target && ts.isStringLiteralLike(target)) found.add(target.text)
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  return [...found]
}
