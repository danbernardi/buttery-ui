import ts from 'typescript';
import { describe, expect, it } from 'vitest';

// Every public export carries TSDoc, so editors and coding agents can explain the API inline.
// This reads the published entries as the type checker sees them and lists what has no doc comment.

const entries = {
  '@buttery-ui/motion': 'index.ts',
  '@buttery-ui/motion/gestures': 'gestures/index.ts',
  '@buttery-ui/motion/layout': 'layout/index.ts',
  '@buttery-ui/motion/react': 'react/index.ts',
};

// Vitest runs from the package's folder; the package has no Node types, so the path comes from TypeScript's own sys.
const srcDir = ts.sys.resolvePath('src') + '/';
const files = Object.values(entries).map((file) => srcDir + file);
const program = ts.createProgram(files, {
  module: ts.ModuleKind.NodeNext,
  moduleResolution: ts.ModuleResolutionKind.NodeNext,
  target: ts.ScriptTarget.ES2022,
  strict: true,
  noEmit: true,
});
const checker = program.getTypeChecker();

const isOwn = (declaration: ts.Declaration) => declaration.getSourceFile().fileName.startsWith(srcDir);
const hasDoc = (symbol: ts.Symbol) =>
  symbol.getDocumentationComment(checker).length > 0 ||
  (symbol.declarations ?? []).some((declaration) => ts.getJSDocCommentsAndTags(declaration).length > 0);

/** The names under an entry with no doc comment: the export itself, or one of its members. */
function undocumented(file: string): string[] {
  const source = program.getSourceFile(file);
  const module = source && checker.getSymbolAtLocation(source);
  if (!module) throw new Error(`Cannot read ${file}`);
  const missing: string[] = [];
  for (const exported of checker.getExportsOfModule(module)) {
    const symbol = exported.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(exported) : exported;
    const name = exported.getName();
    if (!hasDoc(symbol)) missing.push(name);
    // The members of an exported interface or object type: each property and method a reader meets.
    if (symbol.flags & (ts.SymbolFlags.Interface | ts.SymbolFlags.TypeAlias)) {
      for (const member of checker.getDeclaredTypeOfSymbol(symbol).getProperties()) {
        if (!(member.declarations ?? []).some(isOwn)) continue;
        if (!hasDoc(member)) missing.push(`${name}.${member.getName()}`);
      }
    }
  }
  return missing;
}

describe('TSDoc on the public API', () => {
  for (const [entry, file] of Object.entries(entries)) {
    it(`documents every export of ${entry}, and every member of its interfaces`, () => {
      expect(undocumented(srcDir + file)).toEqual([]);
    });
  }
});
