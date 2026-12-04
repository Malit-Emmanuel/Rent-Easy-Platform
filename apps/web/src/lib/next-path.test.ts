import test from 'node:test';
import assert from 'node:assert/strict';
import { afterSignIn } from './next-path';

const id = '3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90';
test('after signing in, a person returns to the home they were looking at', () => {
  assert.equal(afterSignIn(`?next=/homes/${id}`), `/homes/${id}`);
});
test('anything else goes to the start page: no other site, no other route, no tricks', () => {
  for (const n of ['', 'https://evil.example', '//evil.example', '/admin', '/homes', '/homes/x', `/homes/${id}/../../admin`, `/homes/${id}?x=1`, `/homes/${id}%2f..`, 'javascript:alert(1)'])
    assert.equal(afterSignIn(`?next=${encodeURIComponent(n).replace(/%2F/g, '/')}`), '/', n);
  assert.equal(afterSignIn(''), '/');
});
