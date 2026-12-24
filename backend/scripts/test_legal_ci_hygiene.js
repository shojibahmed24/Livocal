import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';

const server = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const buyer = fs.readFileSync(new URL('../pages/buyer_pages.js', import.meta.url), 'utf8');
const buyerRoutes = fs.readFileSync(
  new URL('../routes/buyer.js', import.meta.url),
  'utf8'
);
const legalDocs = fs.readFileSync(
  new URL('../pages/legal_docs.js', import.meta.url),
  'utf8'
);
const publicSiteRoutes = fs.readFileSync(
  new URL('../routes/public_site.js', import.meta.url),
  'utf8'
);
const adminUiRoutes = fs.readFileSync(
  new URL('../routes/admin_ui.js', import.meta.url),
  'utf8'
);

// Terms/privacy honesty (W11) and hashed contact matching disclosure.
assert.ok(legalDocs.includes('Purchased minutes can be transferred to other Livocal users'));
assert.ok(!legalDocs.includes('Minutes are non-transferable and expire as shown at purchase'));
assert.ok(adminUiRoutes.includes("import { csvCell } from '../services/admin/csv.js';"));
assert.ok(!server.includes('function csvCell(value)'));
assert.ok(legalDocs.includes('hashed with SHA-256 on your device before matching'));
assert.ok(!legalDocs.includes('Data Protection Officer'));
assert.ok(legalDocs.includes('governed by the laws of Bangladesh'));
assert.ok(publicSiteRoutes.includes('/.well-known/apple-app-site-association'));
assert.ok(server.includes("const join = verifyJoinToken(String(req.query.token || ''));"));

// Buyer logout CSRF and externalized buyer JS.
assert.match(buyerRoutes, /app\.post\('\/buyer\/logout'[\s\S]{0,160}verifyBuyerCsrf/);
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
const rootGradle = fs.readFileSync(
  new URL('../../android/build.gradle', import.meta.url),
  'utf8'
);
assert.ok(
  !/AarMetadata/.test(rootGradle),
  'Android build must not disable AarMetadata dependency checks'
);
const gradleProps = fs.readFileSync(
  new URL('../../android/gradle.properties', import.meta.url),
  'utf8'
);
assert.ok(
  !/skipDependencyChecks/.test(gradleProps),
  'Android gradle.properties must not skip dependency checks'
);
assert.ok(
  /kotlin\.incremental=false/.test(gradleProps),
  'Kotlin incremental disabled for cross-drive Windows cache safety'
);

// Dart TLS pinning anchors the exact GTS WE1 intermediate (not public roots).
const we1 = new crypto.X509Certificate(
  fs.readFileSync(new URL('../../assets/certs/gts_we1.pem', import.meta.url))
);
const we1Spki = crypto
  .createHash('sha256')
  .update(we1.publicKey.export({ type: 'spki', format: 'der' }))
  .digest('base64');
const pinnedTls = fs.readFileSync(
  new URL('../../lib/shared/services/pinned_tls.dart', import.meta.url),
  'utf8'
);
assert.ok(
  pinnedTls.includes(`'${we1Spki}'`),
  'Dart PinnedTls SPKI constant must match gts_we1.pem'
);
assert.ok(
  pinnedTls.includes("rootBundle.load(pinnedAnchorAsset)"),
  'PinnedTls must load only its pinned intermediate anchor'
);
assert.ok(
  !pinnedTls.includes("rootBundle.load('assets/certs/globalsign_root_ca.pem')"),
  'PinnedTls must not trust the broad GlobalSign root'
);
assert.ok(
  !pinnedTls.includes("rootBundle.load('assets/certs/gts_root_r4.pem')"),
  'PinnedTls must not fall back to root CA trust'
);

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
assert.ok(workflow.includes('npm audit --audit-level=high'), 'CI gates full npm audit');
assert.ok(!workflow.includes('npm audit --omit=dev'), 'CI does not skip dev dependency audit');
const backendJob = workflow.slice(
  workflow.indexOf('  backend:'),
  workflow.indexOf('  android:')
);
assert.match(
  backendJob,
  /java-version: '25'/,
  'backend emulator job uses Java 25 required by firebase-tools 16'
);
assert.match(
  String(pkg.devDependencies?.['firebase-tools'] || ''),
  /^\^?16\./,
  'firebase-tools is upgraded to the audited v16 line'
);
const workflowDir = new URL('../../.github/workflows/', import.meta.url);
let pinnedActions = 0;
for (const name of fs.readdirSync(workflowDir).filter((f) => /\.ya?ml$/.test(f))) {
  const body = fs.readFileSync(new URL(name, workflowDir), 'utf8');
  for (const line of body.split(/\r?\n/)) {
    const match = line.match(/^\s*(?:-\s+)?uses:\s*([^\s#]+)/);
    if (!match) continue;
    const ref = match[1];
    if (ref.startsWith('./') || ref.startsWith('docker://')) continue;
    pinnedActions++;
    assert.match(
      ref,
      /@[0-9a-f]{40}$/,
      `${name}: action ${ref} must be pinned to a full commit SHA`
    );
  }
}
assert.ok(pinnedActions >= 8, 'workflow action pins are checked');

assert.ok(
  fs.existsSync(new URL('./test_storage_rules_emulator.js', import.meta.url)),
  'Storage rules emulator test exists'
);
const firebaseConfig = JSON.parse(
  fs.readFileSync(new URL('../../firebase.json', import.meta.url), 'utf8')
);
assert.equal(firebaseConfig.emulators?.storage?.port, 9199, 'Storage emulator is configured');
assert.match(
  String(pkg.scripts?.['test:emulator'] || ''),
  /--only firestore,auth,storage[\s\S]*test_storage_rules_emulator\.js/,
  'emulator test script runs Storage rules coverage'
);
assert.ok(!fs.existsSync(new URL('../test_client.js', import.meta.url)));
assert.ok(!fs.existsSync(new URL('../tmp-voice-diag.mjs', import.meta.url)));

console.log('Legal/CI/supply-chain checks passed');
