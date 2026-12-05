import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(full);
  }
  return out;
}

describe('encoding', () => {
  it('ningún archivo de src contiene U+FFFD (emoji roto)', () => {
    const bad = walk(join(process.cwd(), 'src')).filter((f) => readFileSync(f, 'utf8').includes('�'));
    expect(bad).toEqual([]);
  });
});
