/**
 * Guards the public privacy policy's translation provider disclosure.
 *
 * Realtime voice translation can run on any registered provider, Google
 * Gemini 4 Live Translate, Palabra.ai or Soniox.ai, selected by the
 * operator/admin. The live policy must disclose all three, keep text
 * translation / AI summaries on Google Gemini, and never mention the retired
 * Microsoft Azure engine.
 *
 * Run: node scripts/test_privacy_provider_copy.js
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync(
  new URL('../pages/legal_docs.js', import.meta.url),
  'utf8'
);
const serverSource = fs.readFileSync(
  new URL('../server.js', import.meta.url),
  'utf8'
);

const englishStart = source.indexOf('<!-- English Content -->');
const bengaliStart = source.indexOf('<!-- Bengali Content -->');
const footerStart = source.indexOf('<footer>', bengaliStart);
assert.ok(englishStart >= 0, 'English privacy block must exist');
assert.ok(bengaliStart > englishStart, 'Bengali privacy block must exist');
assert.ok(footerStart > bengaliStart, 'Bengali privacy block must close');
const englishBlock = source.slice(englishStart, bengaliStart);
const bengaliBlock = source.slice(bengaliStart, footerStart);

assert.match(
  englishBlock,
  /Voice-to-voice translation is performed by the third-party AI speech translation provider configured by Livocal/,
  'privacy policy must disclose the configured third-party voice translation provider'
);
assert.match(
  englishBlock,
  /Google Gemini 4 Live Translate/,
  'privacy policy must name Gemini 4 Live Translate'
);
assert.match(
  englishBlock,
  /Palabra\.ai/,
  'privacy policy must name Palabra.ai as a possible voice translation provider'
);
assert.match(
  englishBlock,
  /Soniox\.ai/,
  'privacy policy must name Soniox.ai as a possible voice translation provider'
);
assert.match(
  englishBlock,
  /currently <strong>Google Gemini 4 Live Translate<\/strong>, <strong>Palabra\.ai<\/strong> or <strong>Soniox\.ai<\/strong>\./,
  'ephemeral processing sentence must list all three voice translation providers'
);
assert.match(
  englishBlock,
  /All three process audio in real time and do not store or train on it\./,
  'privacy policy must state all three providers are realtime and do not store/train'
);
assert.match(
  englishBlock,
  /Text translation and AI summaries are currently processed by Google Gemini\./,
  'privacy policy must keep text translation and AI summaries on Google Gemini'
);
assert.match(
  englishBlock,
  /Google Gemini \/ Google Cloud<\/strong> — voice-to-voice translation \(Gemini 4 Live Translate\) when selected/,
  'subprocessor list must scope Gemini voice translation to when selected'
);
assert.match(
  englishBlock,
  /Palabra\.ai<\/strong> — voice-to-voice translation when selected as the active live translation provider\./,
  'subprocessor list must include Palabra.ai when selected'
);
assert.match(
  englishBlock,
  /Soniox\.ai<\/strong> — voice-to-voice translation when selected as the active live translation provider\./,
  'subprocessor list must include Soniox.ai when selected'
);
assert.match(
  bengaliBlock,
  /ভয়েস-টু-ভয়েস অনুবাদ Livocal-এর কনফিগার করা তৃতীয় পক্ষের AI স্পিচ অনুবাদ প্রোভাইডার \(বর্তমানে Google Gemini 4 Live Translate, Palabra\.ai অথবা Soniox\.ai\) করে। তিনটিই রিয়েল টাইমে অডিও প্রক্রিয়া করে এবং তা সংরক্ষণ বা প্রশিক্ষণে ব্যবহার করে না।/,
  'Bengali privacy block must disclose the configured third-party providers'
);
assert.match(
  bengaliBlock,
  /Google Gemini 4 Live Translate/,
  'Bengali privacy block must name Gemini 4 Live Translate'
);
assert.match(
  bengaliBlock,
  /Palabra\.ai/,
  'Bengali privacy block must name Palabra.ai'
);
assert.match(
  bengaliBlock,
  /Soniox\.ai/,
  'Bengali privacy block must name Soniox.ai'
);
assert.match(
  bengaliBlock,
  /Soniox\.ai<\/strong> — সক্রিয় লাইভ অনুবাদ প্রোভাইডার হিসেবে নির্বাচিত হলে ভয়েস-টু-ভয়েস অনুবাদ।/,
  'Bengali subprocessor list must include Soniox.ai when selected'
);

assert.doesNotMatch(
  source,
  /Azure|AZURE_|Microsoft Azure Speech/,
  'privacy policy copy must not mention Azure'
);
assert.doesNotMatch(
  serverSource,
  /Azure|AZURE_|Microsoft Azure Speech/,
  'server copy must not mention Azure'
);

console.log(
  'OK: privacy policy discloses Gemini + Palabra + Soniox voice translation and removes Azure.'
);

// The Play Data Safety spec must match the same engine disclosure and the real 2FA model.
const dataSafety = fs.readFileSync(
  new URL('../../docs/DATA_SAFETY.md', import.meta.url),
  'utf8'
);
assert.match(dataSafety, /Gemini 4 Live Translate/);
assert.match(dataSafety, /Palabra\.ai/);
assert.match(dataSafety, /Soniox\.ai/);
assert.match(dataSafety, /zero data retention/i);
assert.match(dataSafety, /TOTP/);
assert.doesNotMatch(
  dataSafety,
  /Azure/,
  'Data Safety spec must not mention Azure'
);
assert.doesNotMatch(dataSafety, /Hardware-Backed PIN Protection/);

console.log(
  'OK: Data Safety spec covers Gemini + Palabra + Soniox with zero retention, TOTP and no Azure.'
);
