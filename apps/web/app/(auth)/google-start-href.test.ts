import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { googleStartHref } from './google-start-href';

const here = dirname(fileURLToPath(import.meta.url));
const read = (relative: string): string => readFileSync(join(here, relative), 'utf8');

describe('googleStartHref', () => {
  it('names the page of origin as its only parameter', () => {
    expect(googleStartHref('entrar')).toBe('/auth/google?origem=entrar');
    expect(googleStartHref('cadastro')).toBe('/auth/google?origem=cadastro');
  });

  it('lives in a module that is not a client module, so a server page can call it', () => {
    expect(read('google-start-href.ts')).not.toMatch(/^\s*['"]use client['"]/m);
  });

  it('is not exported from the button file, which is a client module (a server page cannot call it from there)', () => {
    const button = read('GoogleButton.tsx');
    expect(button).toMatch(/^\s*'use client'/m);
    expect(button).not.toMatch(/export\s+(async\s+)?function\s+googleStartHref/);
  });

  it('is imported by the two server pages from this module and from no client file', () => {
    for (const page of ['entrar/page.tsx', 'cadastro/[slug]/page.tsx']) {
      const source = read(page);
      expect(source, page).toMatch(/from '\.\.\/(\.\.\/)?google-start-href'/);
      expect(source, page).not.toMatch(/googleStartHref[^;]*from '[./]*\/GoogleButton'/);
    }
  });
});
