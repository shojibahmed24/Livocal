import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rules = fs.readFileSync(
  path.resolve(__dirname, '../../firestore.rules'),
  'utf8'
);

function block(name) {
  const marker = `match /${name}/`;
  const start = rules.indexOf(marker);
  assert.ok(start >= 0, `missing rules block for ${name}`);
  const end = rules.indexOf('    }', start);
  assert.ok(end > start, `unterminated rules block for ${name}`);
  return rules.slice(start, end);
}

for (const collection of ['public_invoices', 'public_proposals']) {
  const section = block(collection);
  assert.ok(
    section.includes('allow get: if true;'),
    `${collection} must allow get for a known token`
  );
  assert.ok(
    section.includes('allow list: if false;'),
    `${collection} must deny list so the collection cannot be enumerated`
  );
  assert.ok(
    !section.includes('allow read: if true;'),
    `${collection} must not use allow read: if true`
  );
}

const calls = block('calls');
assert.ok(
  calls.includes(".hasOnly([") &&
    calls.includes("'status', 'connectedAt', 'callerLangCode', 'calleeLangCode'"),
  'calls updates must be limited to status/timestamps/language fields'
);
for (const field of [
  'callId',
  'callerName',
  'callerPhone',
  'calleeName',
  'translationEnabled',
  'isTranslatedCall',
  'createdAt',
  'connectedAt',
]) {
  assert.ok(
    calls.includes(`'${field}'`),
    `calls create allow-list must include client field ${field}`
  );
}
const createBlock = calls.slice(
  calls.indexOf('allow create:'),
  calls.indexOf('allow read:')
);
assert.ok(
  createBlock.includes('request.resource.data.keys().hasOnly(['),
  'calls create must restrict keys to the client allow-list'
);
assert.ok(
  !createBlock.includes('providerCostUsd') &&
    !createBlock.includes('translationProvider'),
  'calls create allow-list must exclude server billing fields'
);
for (const field of [
  'offer',
  'answer',
  'iceRestart',
  'answerRestart',
  'calleeNeedsIceRestart',
]) {
  assert.ok(
    calls.includes(`'${field}'`),
    `calls updates must allow the WebRTC signaling field ${field}`
  );
}

const profiles = block('profiles');
assert.ok(
  profiles.includes("'ratingAvg', 'ratingCount'"),
  'profiles must freeze server-managed rating aggregates'
);

// Tombstoning may not be used to rewrite chat history.
assert.ok(
  rules.includes("request.resource.data.content == '🚫 This message was deleted'"),
  'deletedForEveryone must force the canonical tombstone content'
);
assert.ok(
  rules.includes('request.resource.data.attachment == null'),
  'deletedForEveryone must clear the attachment'
);
assert.ok(
  rules.includes("!('deletedForEveryone' in resource.data)") &&
    rules.includes('resource.data.deletedForEveryone != true'),
  'a message tombstone cannot be edited again'
);
assert.ok(
  rules.includes("!('deletedForEveryone' in request.resource.data)"),
  'a flag-only tombstone update must still satisfy the canonical shape'
);
assert.ok(
  rules.includes('|| request.resource.data.deletedForEveryone == true'),
  'a tombstoned message cannot be un-deleted'
);

assert.ok(
  rules.includes("resource.data.timestamp > request.time - duration.value(24, 'h')"),
  'status reads must be limited to the last 24 hours'
);

const indexes = JSON.parse(
  fs.readFileSync(new URL('../../firestore.indexes.json', import.meta.url), 'utf8')
);
assert.ok(
  indexes.fieldOverrides.some(
    (entry) =>
      entry.collectionGroup === 'password_resets' &&
      entry.fieldPath === 'expiresAt' &&
      entry.ttl === true
  ),
  'password_resets must expire automatically'
);

console.log('firestore rules static checks passed');
