import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// `$('id')` throws when the page has no such element (src/ui/ui.ts), and what was still to be set up then is not. So every id
// the code asks for by name has to be in index.html: an element taken out of the page shows up here, not in front of the belt.

const root = fileURLToPath(new URL('..', import.meta.url));
const sources = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(e => {
  const path = join(dir, e.name);
  if (e.isDirectory()) return sources(path);
  return path.endsWith('.ts') && !path.endsWith('.test.ts') ? [path] : [];
});

/** Elements the code makes itself before it asks for them */
const MADE_BY_CODE: string[] = [];

/** `$('a')`, `$button('a')`, `$<HTMLSelectElement>('a')`, `getElementById('a')`; ids put together at run time are not seen */
const ASKS = /(?:\$(?:input|button)?(?:<[^>()]*>)?|getElementById)\(\s*'([^']+)'/g;

describe('every element the code asks for is in the page', () => {
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  const inPage = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]!));
  const asked = sources(join(root, 'src')).flatMap(file => [...readFileSync(file, 'utf8').matchAll(ASKS)].map(m => ({ id: m[1]!, file })));

  it('finds the calls', () => {
    expect(asked.length).toBeGreaterThan(100);
    expect(asked.map(a => a.id)).toContain('stop');
  });

  it('has every one of them in index.html', () => {
    const missing = asked.filter(a => !inPage.has(a.id) && !MADE_BY_CODE.includes(a.id)).map(a => `#${a.id} (${a.file.slice(root.length)})`);
    expect(missing).toEqual([]);
  });
});
