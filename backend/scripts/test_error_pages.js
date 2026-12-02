import assert from 'node:assert/strict';
import { renderErrorPage } from '../pages/error_pages.js';

const page = renderErrorPage({
  status: 404,
  title: '<script>alert(1)</script>',
  message: 'a & b',
  homeUrl: 'https://livocal.app/?x="1"',
});

assert.ok(page.includes('404'));
assert.ok(page.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
assert.ok(!page.includes('<script>alert(1)</script>'));
assert.ok(page.includes('a &amp; b'));
assert.ok(page.includes('https://livocal.app/?x=&quot;1&quot;'));
assert.ok(page.includes('name="robots" content="noindex"'));

const fallback = renderErrorPage();
assert.ok(fallback.includes('Something went wrong'));
assert.ok(fallback.includes('500'));

console.log('error page checks passed');
