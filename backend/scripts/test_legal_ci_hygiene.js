import assert from 'node:assert/strict';
import fs from 'node:fs';

const server = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const buyer = fs.readFileSync(new URL('../pages/buyer_pages.js', import.meta.url), 'utf8');

// Terms/privacy honesty (W11) and hashed contact matching disclosure.
assert.ok(server.includes('Purchased minutes can be transferred to other Livocal users'));
assert.ok(!server.includes('Minutes are non-transferable and expire as shown at purchase'));
assert.ok(server.includes('hashed with SHA-256 on your device before matching'));
assert.ok(!server.includes('Data Protection Officer'));
assert.ok(server.includes('governed by the laws of Bangladesh'));
assert.ok(server.includes('/.well-known/apple-app-site-association'));
assert.ok(server.includes("const join = verifyJoinToken(String(req.query.token || ''));"));

// Buyer logout CSRF and externalized buyer JS.
assert.match(server, /app\.post\('\/buyer\/logout'[\s\S]{0,160}verifyBuyerCsrf/);
assert.ok(!buyer.includes('<script>'));
assert.ok(!buyer.includes('onchange='));

// Android manifest removes advertising permissions and iOS metadata is present.
const manifest = fs.readFileSync(
  new URL('../../android/app/src/main/AndroidManifest.xml', import.meta.url),
  'utf8'
);
assert.ok(manifest.includes('com.google.android.gms.permission.AD_ID" tools:node="remove"'));
assert.ok(manifest.includes('ACCESS_ADSERVICES_AD_ID" tools:node="remove"'));
const info = fs.readFileSync(new URL('../../ios/Runner/Info.plist', import.meta.url), 'utf8');
assert.ok(info.includes('<string>livocal</string>'));
assert.ok(info.includes('NSFaceIDUsageDescription'));
assert.ok(!info.includes('<string>voip</string>'));

// Supply chain: no discontinued phone_number package, Docker/Node 22 aligned.
const pubspec = fs.readFileSync(new URL('../../pubspec.yaml', import.meta.url), 'utf8');
assert.ok(!pubspec.includes('phone_number:'));
const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
assert.ok(String(pkg.engines?.node || '').includes('22'));
const workflow = fs.readFileSync(
  new URL('../../.github/workflows/flutter_ci.yml', import.meta.url),
  'utf8'
);
assert.ok(workflow.includes("node-version: '22'"));
assert.ok(workflow.includes('flutter build apk --debug'));
assert.ok(!fs.existsSync(new URL('../test_client.js', import.meta.url)));
assert.ok(!fs.existsSync(new URL('../tmp-voice-diag.mjs', import.meta.url)));

console.log('Legal/CI/supply-chain checks passed');
