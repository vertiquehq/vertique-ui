import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import ts from 'typescript'

const isReadonly = node => Boolean(ts.getCombinedModifierFlags(node) & ts.ModifierFlags.Readonly)

// Resolve an exported interface or type alias by name, following re-exports, never by searching text.
function exportedShape(types, file, name) {
  const module = file && types.getSymbolAtLocation(file)
  const found = module && types.getExportsOfModule(module).find(symbol => symbol.name === name)
  const symbol = found && (found.flags & ts.SymbolFlags.Alias ? types.getAliasedSymbol(found) : found)
  return symbol?.declarations?.some(node => ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) ? symbol : undefined
}

// An element opts into event metadata by exporting `<Interface>EventMap` (an interface or a type alias)
// from its entry. Without one there is no `events` key at all. A map that only the declaring module
// exports is an error: hosts could never import it, so framework entries would silently lack handlers.
function eventMap(types, program, entryPath, element, name, tagName) {
  const declared = element.getSymbol().declarations?.[0]?.getSourceFile()
  const symbol = exportedShape(types, program.getSourceFile(entryPath), name)
  if (!symbol) {
    if (exportedShape(types, declared, name)) {
      throw new Error(name + ' is declared for ' + tagName + ' but not exported from the ' + entryPath.split('/').pop() + ' entry. Export it from the entry.')
    }
    return undefined
  }
  const events = []
  for (const property of types.getDeclaredTypeOfSymbol(symbol).getProperties()) {
    const declaration = property.valueDeclaration
    if (!declaration || declaration.getSourceFile().isDeclarationFile || !ts.isPropertySignature(declaration)) continue
    events.push({
      name: property.name, type: { text: declaration.type.getText() },
      description: ts.displayPartsToString(property.getDocumentationComment(types)),
    })
  }
  return events
}

// Match public tag names to the entry that defines them, never to the private
// rendering class. Editors should show only the supported DOM surface.
// Returns what each element declares, for the optional framework type entries.
export async function writeElements({ dir, slug, entries: sources }, program, entries) {
  const types = program.getTypeChecker()
  const byEntry = new Map()
  const model = []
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
    if (!sources[entry]) throw new Error(slug + ': unknown entry ' + entry + ' for ' + tagName)
    const element = surface.get(tagName)
    if (!element) throw new Error('Declare a public HTMLElementTagNameMap entry for ' + tagName)
    const name = element.getSymbol().getName()
    const members = []
    for (const property of element.getProperties()) {
      const declaration = property.valueDeclaration
      if (!declaration || declaration.getSourceFile().isDeclarationFile) continue
      const description = ts.displayPartsToString(property.getDocumentationComment(types))
      if (ts.isPropertySignature(declaration)) {
        const member = { name: property.name, kind: 'field', type: { text: declaration.type.getText() }, description }
        if (isReadonly(declaration)) member.readonly = true
        members.push(member)
      } else if (ts.isMethodSignature(declaration)) {
        members.push({
          name: property.name, kind: 'method', description,
          parameters: declaration.parameters.map(parameter => {
            const item = { name: parameter.name.getText(), type: { text: parameter.type?.getText() ?? 'any' } }
            if (parameter.questionToken || parameter.initializer) item.optional = true
            if (parameter.dotDotDotToken) item.rest = true
            return item
          }),
          return: { type: { text: declaration.type?.getText() ?? types.typeToString(types.getSignatureFromDeclaration(declaration).getReturnType()) } },
        })
      }
    }
    const events = eventMap(types, program, sources[entry], element, name + 'EventMap', tagName)
    const described = { kind: 'class', name, tagName, customElement: true, members }
    if (events) described.events = events
    model.push({
      tagName, entry, name, exported: Boolean(exportedShape(types, program.getSourceFile(sources[entry]), name)), map: events ? name + 'EventMap' : undefined,
      writable: members.filter(member => member.kind === 'field' && !member.readonly).map(member => member.name),
    })
    const group = byEntry.get(entry) ?? { kind: 'javascript-module', path: 'dist/' + entry + '.js', declarations: [], exports: [] }
    group.declarations.push(described)
    group.exports.push({ kind: 'custom-element-definition', name: tagName, declaration: { name, module: group.path } })
    byEntry.set(entry, group)
  }
  const manifest = { schemaVersion: '1.0.0', modules: [...byEntry.values()] }
  await writeFile(join(dir, 'dist/custom-elements.json'), JSON.stringify(manifest, null, 2) + '\n')
  return model
}
