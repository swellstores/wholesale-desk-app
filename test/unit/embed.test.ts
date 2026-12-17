/// <reference types="vite/client" />
// The storefront blocks (frontend/public/embed.js), read as text: what the storefront's guide asks of every block that a
// screenshot can't show (scripts/embed-shots.mjs renders and checks the rest in Chrome).
import { describe, it, expect } from 'vitest';

const embed = Object.values(import.meta.glob('../../frontend/public/embed.js', { eager: true, query: '?raw', import: 'default' }))[0] as string;
const css = /const CSS = `([\s\S]*?)`;/.exec(embed)?.[1] ?? '';

describe('the storefront blocks', () => {
  it('read nothing of the page outside their element (no host markup to tell where they are)', () => {
    expect(embed).not.toMatch(/\.closest\(|data-block-type|document\.querySelector/);
  });

  it('style a page\'s h1 (a block page\'s body) like their own heading', () => {
    expect(css).not.toBe('');
    expect(css).toMatch(/(^|\n|,)h1,h2[,{][^}]*\{[^}]*margin:0/);
    expect(css).toMatch(/(^|\n)h1,h2\{font-family:var\(--swell-font-heading/);
    expect(css).toMatch(/(^|\n)h1\{font-size:/);
  });

  it('a line under the heading the merchant left empty is the storefront\'s word', () => {
    expect(embed).toContain("text(props, 'text', t('apply_text'))");
    expect(embed).toContain("text(props, 'text', t('qo_text'))");
    expect(embed).not.toMatch(/typeof props\.text === 'string'/);
  });

  it('wholesale info on account pages shows on sign-in and sign-up only', () => {
    const src = /const inAccount = [^\n]*\n[\s\S]*?const signInView = [^\n]*/.exec(embed)?.[0] ?? '';
    const { signInView } = new Function(`${src}\nreturn { signInView };`)() as { signInView: (c: object) => boolean };
    const account = (view?: string) => ({ page: { type: 'account', ...(view ? { view } : {}) } });
    expect([account('login'), account('signup'), account(), { page: { type: 'content' } }, {}].map(signInView)).toEqual([true, true, true, true, true]);
    expect([account('overview'), account('order'), account('recover')].map(signInView)).toEqual([false, false, false]);
    expect(embed).toMatch(/function mountInfo\([^)]*\) \{\n[^\n]*\n\s*if \(!signInView\(context\)\) return stop;/);
  });

  it('show a skeleton shaped like the block while it loads, with "Loading…" only for screen readers', () => {
    const shapes = [...embed.matchAll(/loading\(box, t(?:, '([a-z]+)')?\);/g)].map((m) => m[1] ?? 'card');
    expect(shapes.length).toBeGreaterThan(10);
    const declared = /const SKELETONS = \{([\s\S]*?)\n  \};/.exec(embed)?.[1] ?? '';
    for (const shape of new Set(shapes)) expect(declared, shape).toMatch(new RegExp(`\\n    ${shape}: `));
    expect(embed).toMatch(/h\('div', \{ class: 'skel', role: 'status' \},\n\s*h\('span', \{ class: 'sr' \}, t\('loading'\)\),\n\s*h\('div', \{ class: 'wd', 'aria-hidden': 'true' \}/);
    expect(css).toMatch(/@media \(prefers-reduced-motion:reduce\)\{\.sk\{animation:none\}\}/);
  });

  it('keep a refused PO number only in the page, briefly: never in the browser\'s storage', () => {
    expect(embed).not.toMatch(/sessionStorage|localStorage/);
  });
});
