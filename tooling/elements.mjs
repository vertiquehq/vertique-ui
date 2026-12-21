import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import ts from 'typescript'

// Match public tag names to the entry that defines them, never to the private
// rendering class. Editors should show only the supported DOM surface.
const elements = {
  'ui-console': { 'vertique-console': 'index' },
  'ui-table': { 'vertique-table': 'index' },
  'ui-forms': { 'vertique-form': 'index' },
}

export async function writeElements({ dir, slug }, program) {
  const entries = elements[slug]
  if (!entries) return
  const types = program.getTypeChecker()
  const byEntry = new Map()
  const surface = new Map()
  for (const file of program.getSourceFiles()) {
    if (file.isDeclarationFile) continue
    ts.forEachChild(file, function visit(node) {
      if (ts.isInterfaceDeclaration(node) && node.name.text === 'HTMLElementTagNameMap') {
        for (const field of node.members) surface.set(field.name.text, types.getTypeAtLocation(field))
      }
      ts.forEachChild(node, visit)
    })
  }
  for (const [tagName, entry] of Object.entries(entries)) {
    const element = surface.get(tagName)
    if (!element) throw new Error('Declare a public HTMLElementTagNameMap entry for ' + tagName)
    const name = element.getSymbol().getName()
    const members = []
    for (const property of element.getProperties()) {
      const field = property.valueDeclaration
      if (!field || field.getSourceFile().isDeclarationFile || !ts.isPropertySignature(field)) continue
      members.push({
        name: property.name, kind: 'field', type: { text: field.type.getText() },
        description: ts.displayPartsToString(property.getDocumentationComment(types)),
      })
    }
    const group = byEntry.get(entry) ?? { kind: 'javascript-module', path: 'dist/' + entry + '.js', declarations: [], exports: [] }
    group.declarations.push({ kind: 'class', name, tagName, customElement: true, members })
    group.exports.push({ kind: 'custom-element-definition', name: tagName, declaration: { name, module: group.path } })
    byEntry.set(entry, group)
  }
  const manifest = { schemaVersion: '1.0.0', modules: [...byEntry.values()] }
  await writeFile(join(dir, 'dist/custom-elements.json'), JSON.stringify(manifest, null, 2) + '\n')
}
