import ts from 'typescript';
import { describe, expect, it } from 'vitest';

// The core, gestures and layout entries import nothing outside the package: no React (a peer
// dependency of the React entry only), and no runtime dependency at all. This follows every
// import from each entry, as written in the source, and lists the ones that leave the package.

const srcDir = ts.sys.resolvePath('src') + '/';

/** Every bare (non-relative) module an entry reaches, following its relative imports. */
function externalImports(entry: string): string[] {
  const seen = new Set<string>();
  const external = new Set<string>();
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    const text = ts.sys.readFile(file);
    if (text === undefined) throw new Error(`Cannot read ${file}`);
    for (const { fileName } of ts.preProcessFile(text, true, true).importedFiles) {
      if (!fileName.startsWith('.')) external.add(fileName);
      else visit(ts.sys.resolvePath(file.replace(/[^/]+$/, '') + fileName).replace(/\.js$/, '.ts'));
    }
  };
  visit(srcDir + entry);
  return [...external];
}

describe('entry imports', () => {
  for (const entry of ['index.ts', 'gestures/index.ts', 'layout/index.ts']) {
    it(`${entry} imports nothing from outside the package, React included`, () => {
      expect(externalImports(entry)).toEqual([]);
    });
  }

  it('react/index.ts imports only React from outside the package', () => {
    expect(externalImports('react/index.ts')).toEqual(['react']);
  });
});
