/// <reference types="vite/client" />
// The storefront blocks' words (frontend/public/embed.js) and swell.json storefront.text: the blocks' built-in English is
// exactly the declared words, every word a block asks for is declared, every declared word is used, and the blocks use
// the storefront's words for the page when it gives them. embed.js is a plain script for the storefront's page, so its
// words part (between "// <words>" and "// </words>") is read here as text and run on its own.
import { describe, it, expect } from 'vitest';
import { QO_WORDS } from '../../functions/lib/quick-order';

const files = import.meta.glob(['../../frontend/public/embed.js', '../../swell.json'], { eager: true, query: '?raw', import: 'default' }) as Record<string, string>;
const embed = files['../../frontend/public/embed.js'];
const text = JSON.parse(files['../../swell.json']).storefront.text;

const part = /\/\/ <words>[^\n]*\n([\s\S]*?)\n\s*\/\/ <\/words>/.exec(embed)?.[1] ?? '';
type Values = Record<string, unknown>;
type Context = { text?: Record<string, unknown>; t?: (key: string, values?: Values) => string; storefront?: { locale?: string } };
const { WORDS, wordsOf } = new Function(`${part}\nreturn { WORDS, wordsOf };`)() as {
  WORDS: Record<string, unknown>;
  wordsOf: (context: Context) => (key: string, values?: Values) => string;
};
// embed.js without its words: the code that asks for them
const code = embed.replace(part, '');
// a quote's status word: t(`quote_${q.status}`) for each of STATUS
const statusWords = (/const STATUS = \[([^\]]*)\]/.exec(code)?.[1].match(/[a-z]+/g) ?? []).map((s) => `quote_${s}`);
// what the app's quick order check says, worded by its code: t(s.code, s.values) for each of QO_SAID
const saidWords = [...(/const QO_SAID = \[([^\]]*)\]/.exec(code)?.[1].matchAll(/'([a-z][a-z0-9_]*)'/g) ?? [])].map((m) => m[1]);

describe('the storefront blocks\' words', () => {
  it('the built-in English is swell.json\'s storefront.text words, exactly', () => {
    expect(part).not.toBe('');
    expect(WORDS).toEqual(text.words);
  });

  it('every word a block asks for is declared', () => {
    const asked = new Set<string>();
    for (const m of code.matchAll(/\bt\(\s*([^,)]*)/g)) for (const k of m[1].matchAll(/(?<![=!]==\s*)'([a-z][a-z0-9_]*)'/g)) asked.add(k[1]); // not a value compared
    for (const k of statusWords) asked.add(k);
    for (const k of saidWords) asked.add(k);
    // the cart's notices, worded through a map
    for (const k of /const NOTICE_WORDS = \{([^}]*)\}/.exec(code)![1].matchAll(/'([a-z][a-z0-9_]*)'/g)) asked.add(k[1]);
    expect(asked.size).toBeGreaterThan(100);
    expect([...asked].filter((k) => !(k in text.words))).toEqual([]);
  });

  it('every declared word is used', () => {
    expect(statusWords).toHaveLength(6);
    const unused = Object.keys(text.words).filter((k) => !code.includes(`'${k}'`) && !statusWords.includes(k));
    expect(unused).toEqual([]);
  });

  it('the app\'s quick order check says only declared words, in the same English, and the block words each one', () => {
    expect(saidWords).toEqual(Object.keys(QO_WORDS));
    for (const [k, english] of Object.entries(QO_WORDS)) expect([k, text.words[k]]).toEqual([k, english]);
    const t = wordsOf({});
    expect(t('qo_round_case', { sku: 'CUP-12', from: 10, to: 12, inc: 6 })).toBe('CUP-12 10 → 12 (sold in cases of 6)');
    expect(t('qo_line_not_sku', { line: 3, sku: 'A^B' })).toBe('Line 3: "A^B" isn\'t a SKU');
    expect(t('qo_and_more', { count: 2 })).toBe('and 2 more');
  });

  it('built in: fills placeholders and picks English plural forms', () => {
    const t = wordsOf({});
    expect(t('quote', { number: 'Q-1004' })).toBe('Quote Q-1004');
    expect(t('quote_lines', { count: 1 })).toBe('1 line');
    expect(t('quote_lines', { count: 3 })).toBe('3 lines');
    expect(t('qo_add_rest', { count: 1 })).toBe('Add the other line');
    expect(t('terms_used_of', { used: '$1', limit: '$5' })).toBe('$1 used of $5');
    expect(t('nope')).toBe('nope');
  });

  it('the storefront\'s words for the page first, through its t; the built-in English for any it lacks', () => {
    const calls: unknown[] = [];
    const words = { quotes_title: 'Tus cotizaciones', quote_lines: { one: '{count} línea', other: '{count} líneas' } };
    const t = wordsOf({ text: words, t: (key, values) => (calls.push([key, values]), key === 'quotes_title' ? 'Tus cotizaciones' : `${values?.count} líneas`), storefront: { locale: 'es' } });
    expect(t('quotes_title')).toBe('Tus cotizaciones');
    expect(t('quote_lines', { count: 2 })).toBe('2 líneas');
    expect(t('terms_title')).toBe('Payment terms');
    expect(calls).toEqual([['quotes_title', undefined], ['quote_lines', { count: 2 }]]);
  });

  it('the storefront\'s words without its t: filled here, plural forms for the page\'s language', () => {
    const t = wordsOf({ text: { quote_lines: { one: '{count} línea', many: '{count} de líneas', other: '{count} líneas' } }, storefront: { locale: 'es' } });
    expect(t('quote_lines', { count: 1 })).toBe('1 línea');
    expect(t('quote_lines', { count: 4 })).toBe('4 líneas');
    expect(t('quote_lines', { count: 1_000_000 })).toBe('1000000 de líneas');
  });
});
