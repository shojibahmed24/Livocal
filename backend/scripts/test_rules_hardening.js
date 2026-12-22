import assert from 'node:assert/strict';
import fs from 'node:fs';

const rules = fs.readFileSync(
  new URL('../../firestore.rules', import.meta.url),
  'utf8'
);
const storage = fs.readFileSync(
  new URL('../../storage.rules', import.meta.url),
  'utf8'
);

const section = (name) => {
  const start = rules.indexOf(`match /${name}/`);
  assert.ok(start > 0, `missing section ${name}`);
  return rules.slice(start, start + 14000);
};

const bookings = section('bookings');
assert.ok(
  bookings.includes("affectedKeys().hasOnly([") &&
    bookings.includes("'rescheduleStatus'") &&
    bookings.includes("'startAt', 'endAt'") &&
    !bookings.includes("request.resource.data.guestName == request.resource.data"),
  'booking host updates are limited to scheduling fields'
);

const profiles = section('profiles');
for (const field of ['ratingAvg', 'ratingCount', 'ratingSum', 'viewCount']) {
  assert.ok(profiles.includes(`'${field}'`), `profiles freeze ${field}`);
}
assert.ok(
  profiles.includes('ownsSlug(request.resource.data.slug)'),
  'profile slug changes must own a slug lease'
);
assert.ok(
  rules.includes('function ownsSlug(slug)'),
  'slug lease ownership helper exists'
);

const users = section('users');
assert.ok(
  users.includes('!resource.data.keys().hasAny([') &&
    users.includes("'phoneNumber'") &&
    users.includes("match /notification_settings/{settingId}"),
  'legacy user PII is hidden and notification settings are owner-only'
);

const messages = rules.slice(
  rules.indexOf('match /messages/{messageId}'),
  rules.indexOf('match /chat_settings/')
);
assert.ok(
  messages.includes('validMessageCreate(request.resource.data, messageId, receiverId)') &&
    messages.includes('validSystemMessageCreate(request.resource.data, receiverId)'),
  'message creates use strict validators'
);
assert.ok(
  rules.includes("data.action == 'STATUS_UPDATE'") &&
    rules.includes("data.targetId is string") &&
    rules.includes("exists(/databases/$(database)/documents/chats/$(request.auth.uid)/messages/$(data.targetId))"),
  'system messages are constrained to seen receipts referencing a real message'
);
assert.ok(
  /request\.auth\.uid == resource\.data\.senderId\s+&& request\.resource\.data\.content == '🚫 This message was deleted'/.test(
    rules
  ),
  'only the sender can tombstone a message'
);
assert.ok(
  !/affectedKeys\(\)\.hasOnly\(\[\s*'status', 'deliveredAt', 'readAt', 'expiresAt'/.test(
    messages
  ),
  'expiresAt is immutable after create'
);
assert.ok(
  rules.includes('function validAttachment(att)') &&
    rules.includes("isAllowedMediaUrl(att.url, 'chat')") &&
    rules.includes('data.expiresAt <= request.time + duration.value(2184'),
  'attachments, URLs and expiry are validated'
);

const chatSettings = section('chat_settings');
assert.ok(
  chatSettings.includes('resource.data.participants.size() == 2') &&
    chatSettings.includes('request.auth.uid in resource.data.participants') &&
    chatSettings.includes("affectedKeys().hasOnly(['disappearingDuration', 'updatedBy', 'updatedAt'])"),
  'chat settings require real participant pair and freeze membership'
);

const calls = section('calls');
assert.ok(
  calls.includes('request.resource.data.callId == callId') &&
    calls.includes("request.resource.data.offer.keys().hasOnly(['type', 'sdp'])") &&
    calls.includes('request.resource.data.expiresAt <= request.time + duration.value(24'),
  'calls bind path id, validate SDP shape and transcript expiry'
);

const statuses = section('statuses');
assert.ok(
  statuses.includes('request.resource.data.keys().hasOnly([') &&
    statuses.includes('request.resource.data.timestamp <= request.time + duration.value(1') &&
    statuses.includes("isAllowedMediaUrl(request.resource.data.mediaUrl, 'status')") &&
    statuses.includes('allow update: if false;'),
  'statuses validate shape, timestamp bounds and media ownership URL shape'
);

assert.ok(
  rules.includes("match /media_assets/{assetId}") &&
    rules.includes("match /trial_phones/{phoneKey}") &&
    rules.includes("data.type in ['mfs', 'crypto']") &&
    rules.includes("request.resource.data.reportedUserId != request.auth.uid"),
  'new server-owned collections and P2P/report shapes are hardened'
);

// Storage rules: private/read shape, CV rule, list denied everywhere.
assert.ok(storage.includes('match /documents/{userId}/{fileName}'));
assert.ok(
  storage.includes('request.resource.contentType == \'application/pdf\''),
  'CV uploads are PDF only'
);
assert.ok(!storage.includes('allow read'), 'storage rules use explicit get/list');
assert.ok(
  (storage.match(/allow list: if false;/g) || []).length >= 5,
  'storage list is explicitly denied'
);
assert.ok(
  storage.includes('allow update: if false;') &&
    storage.includes("fileName.matches(request.auth.uid + '\\\\.(jpg|jpeg|png|webp)')"),
  'storage updates are immutable and avatar names are owner-scoped'
);

console.log('rules hardening checks passed');
