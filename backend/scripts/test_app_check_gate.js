import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  isAppCheckProtectedPath,
  normalizeAppCheckPath,
} from '../services/app_check_gate.js';

const protectedPaths = new Set([
  '/api/auth/otp/send',
  '/api/auth/2fa/verify',
  '/api/account/delete',
  '/api/contact/match',
  '/api/share/invoice',
]);
for (const variant of [
  '/api/auth/otp/send',
  '/api/auth/otp/send/',
  '/api/auth/otp/send///',
  '/API/AUTH/OTP/SEND',
  '/api/auth/otp/send?foo=1',
  '//api/auth/otp/send',
  '/api/auth/%6ft%70/send',
  '/api/auth/2FA/verify/',
  '/api/account/delete/',
]) {
  assert.equal(
    isAppCheckProtectedPath(variant, protectedPaths),
    true,
    `protected path variant: ${variant}`
  );
}
for (const safe of [
  '/api/public/profile/slug',
  '/api/wallet/balance',
  '/api/auth/otp/send-other',
]) {
  assert.equal(
    isAppCheckProtectedPath(safe, protectedPaths),
    false,
    `non-protected path: ${safe}`
  );
}
assert.equal(normalizeAppCheckPath('/API/Auth/Otp/Send/'), '/api/auth/otp/send');
assert.equal(isAppCheckProtectedPath('/api/%E0%A4%A', protectedPaths), true);

const serverSource = fs.readFileSync(
  new URL('../server.js', import.meta.url),
  'utf8'
);
const pathsMatch = serverSource.match(
  /const APP_CHECK_PROTECTED_PATHS = new Set\(\[([\s\S]*?)\]\);/
);
assert.ok(pathsMatch, 'APP_CHECK_PROTECTED_PATHS exists');
const pathsBlock = pathsMatch[1];
for (const required of [
  '/api/auth/2fa/verify',
  '/api/account/delete',
  '/api/notify/chat-message',
  '/api/notify/delete-message',
  '/api/webrtc/ice-servers',
  '/api/turn-credentials',
  '/api/contacts/match',
]) {
  assert.ok(pathsBlock.includes(`'${required}'`), `protected list has ${required}`);
}
const middlewareStart = serverSource.indexOf('app.use(async (req, res, next) => {');
assert.ok(middlewareStart > 0);
const middleware = serverSource.slice(middlewareStart, middlewareStart + 900);
assert.ok(
  middleware.includes('isAppCheckProtectedPath(req.path, APP_CHECK_PROTECTED_PATHS)') &&
    !middleware.includes('APP_CHECK_PROTECTED_PATHS.has(req.path)'),
  'middleware uses normalized path matching'
);

const flutterChecks = [
  ['lib/features/chat/views/widgets/send_payment_sheet.dart', 'recipient-payment-settings'],
  ['lib/features/settings/views/payment_settings_screen.dart', 'my-payment-settings'],
  ['lib/features/settings/services/block_service.dart', 'contacts/match'],
  ['lib/features/auth/domain/auth_service.dart', 'accountDeleteUrl'],
  ['lib/shared/repositories/push_notifications.dart', 'chatNotifyMessageUrl'],
  ['lib/features/calls/services/webrtc_call_client.dart', 'iceServersUrl'],
];
const repoRoot = new URL('../../', import.meta.url);
for (const [relativePath] of flutterChecks) {
  const source = fs.readFileSync(new URL(relativePath, repoRoot), 'utf8');
  assert.ok(
    source.includes('AppCheckService.withAppCheck'),
    `App Check header used in ${relativePath}`
  );
}

console.log('App Check gate checks passed');
