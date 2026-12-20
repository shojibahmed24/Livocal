#!/usr/bin/env node
/**
 * Livocal release preflight. Read-only: checks the local tree and live relay,
 * prints PASS/BLOCK lines, and exits non-zero while any hard blocker remains.
 *
 * Run from the repo root: node tool/release_preflight.js
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const rows = [];
let blocked = 0;

function pass(label, detail = '') {
  rows.push(`PASS  ${label}${detail ? ` — ${detail}` : ''}`);
}
function block(label, detail) {
  blocked++;
  rows.push(`BLOCK ${label} — ${detail}`);
}

// 1. Version and build number
const pubspec = fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8');
const version = pubspec.match(/^version:\s*(\S+)/m)?.[1] || '';
if (/^[0-9]+\.[0-9]+\.[0-9]+\+[0-9]+$/.test(version)) {
  pass('version+build', version);
} else {
  block('version+build', `pubspec version is "${version}" (expected x.y.z+N)`);
}

// 2. Release signing
const keyProps = path.join(root, 'android', 'key.properties');
if (fs.existsSync(keyProps)) {
  const props = fs.readFileSync(keyProps, 'utf8');
  const storeFile = props.match(/^storeFile=(.+)$/m)?.[1]?.trim();
  if (storeFile && fs.existsSync(storeFile)) {
    pass('release keystore', 'key.properties + storeFile found');
  } else {
    block('release keystore', 'key.properties exists but storeFile is missing');
  }
} else {
  block('release keystore', 'android/key.properties is missing');
}

// 3. Live translation probe
try {
  const res = await fetch('https://livocal.app/health', {
    signal: AbortSignal.timeout(20000),
  });
  const health = await res.json();
  const probe = health?.translationProbe || {};
  const provider = probe.provider || 'none';
  const healthy =
    probe.state === 'ready' ||
    probe.state === 'open' ||
    ((provider === 'palabra' || provider === 'soniox') &&
      probe.state === 'configured');
  if (healthy) {
    pass(
      'Translation live probe',
      `${provider}/${probe.state} @ ${health.commit || 'unknown'}`
    );
  } else {
    block(
      'Translation live probe',
      `${provider}:${probe.state || 'unknown'}:${probe.code || '?'} ${
        probe.reason ? `— ${String(probe.reason).slice(0, 80)}` : ''
      }`
    );
  }
} catch (err) {
  block('Translation live probe', `health request failed: ${err.message}`);
}

// 4. PWA endpoints
try {
  const res = await fetch('https://livocal.app/manifest.webmanifest', {
    signal: AbortSignal.timeout(20000),
  });
  const manifest = await res.json();
  if (res.ok && manifest.start_url === '/') {
    pass('PWA manifest', `start_url=${manifest.start_url}`);
  } else {
    block(
      'PWA manifest',
      `HTTP ${res.status} / start_url=${manifest.start_url}`
    );
  }
} catch (err) {
  block('PWA manifest', err.message);
}
try {
  const res = await fetch('https://livocal.app/sw.js', {
    signal: AbortSignal.timeout(20000),
  });
  const text = await res.text();
  if (res.ok && text.includes('fetch')) pass('PWA worker', `HTTP ${res.status}`);
  else block('PWA worker', `HTTP ${res.status}`);
} catch (err) {
  block('PWA worker', err.message);
}

// 5. Phone
try {
  const candidates = [
    process.env.ADB_PATH,
    path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk', 'platform-tools', 'adb.exe'),
    'adb',
  ].filter(Boolean);
  let out = '';
  let lastErr = null;
  for (const adb of candidates) {
    try {
      out = execFileSync(adb, ['devices'], { encoding: 'utf8' });
      lastErr = null;
      break;
    } catch (err) {
      lastErr = err;
    }
  }
  if (lastErr) throw lastErr;
  const count = out
    .split(/\r?\n/)
    .filter((line) => /\tdevice$/.test(line)).length;
  if (count > 0) pass('adb device', `${count} online`);
  else block('adb device', 'no online device for the two-phone test');
} catch (err) {
  block('adb device', `adb not available: ${err.message.split('\n')[0]}`);
}

// 6. Clean tree
try {
  const status = execFileSync('git', ['status', '--porcelain'], {
    encoding: 'utf8',
  });
  const dirty = status
    .split(/\r?\n/)
    .filter(Boolean)
    .filter((line) => !line.endsWith('.superpowers/'));
  if (dirty.length === 0) pass('git tree', 'clean');
  else block('git tree', `${dirty.length} uncommitted path(s)`);
} catch (err) {
  block('git tree', err.message);
}

console.log('\nLivocal release preflight\n');
for (const row of rows) console.log(row);
console.log(
  `\n${blocked === 0 ? 'READY' : 'NOT READY'} — ${blocked} blocker(s)\n`
);
process.exit(blocked === 0 ? 0 : 1);
