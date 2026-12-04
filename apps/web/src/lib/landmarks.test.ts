import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

// S23: every page frame has one main landmark and a skip link to it (found by an automated accessibility scan).
const src = readFileSync(new URL('../components/Header.tsx', import.meta.url), 'utf8');

test('each of the three frames has a skip link, and main landmarks are named main', () => {
  assert.equal((src.match(/className="skip"/g) ?? []).length, 3);
  assert.equal((src.match(/<main id="main"/g) ?? []).length, 3);
  assert.doesNotMatch(src, /<div className="sitemain">/);
});
test('the language picker in the side bar keeps readable text colour', () => {
  assert.match(readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8'), /\.side \.foot label \{ color:var\(--side-fg\)/);
});
test('a secondary button keeps readable text when hovered', () => {
  assert.match(readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8'), /button\.secondary:hover:not\(:disabled\) \{ background:#efece7; color:var\(--fg\)/);
});
