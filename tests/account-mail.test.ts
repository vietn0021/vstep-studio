import assert from 'node:assert/strict';
import test from 'node:test';
import { accountMailMessage } from '../server/account-mail.ts';

test('uses the configured public origin and keeps account tokens in the URL fragment', () => {
  const token = 'A'.repeat(43);
  const verify = accountMailMessage('https://example.test/extra?from=configuration', 'verify-email', token);
  const reset = accountMailMessage('https://example.test', 'reset-password', token);
  assert.match(verify.text, /hết hạn sau 30 phút/);
  assert.match(reset.text, /hết hạn sau 20 phút/);
  for (const [mode, message] of [['verify', verify], ['reset', reset]] as const) {
    const link = message.text.split('\n').find((line) => line.startsWith('https://'));
    assert.ok(link);
    const url = new URL(link);
    assert.equal(url.origin, 'https://example.test');
    assert.equal(url.pathname, '/');
    assert.equal(url.search, '');
    assert.equal(url.hash, `#account/${mode}/${token}`);
  }
});
