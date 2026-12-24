import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:livocal/features/status/services/status_audience.dart';
import 'package:livocal/shared/utils/app_localizations.dart';
import 'package:livocal/shared/utils/app_lock_state.dart';
import 'package:livocal/shared/utils/phone_normalizer.dart';

void main() {
  group('status audience privacy', () {
    const contacts = ['u1', 'u2', 'u3', 'blocked'];

    test('contacts mode excludes blocked users', () {
      expect(
        StatusAudience.resolve(
          registeredUids: contacts,
          privacySetting: 'contacts',
          excluded: const [],
          only: const [],
          blockedIds: const ['blocked'],
        ),
        ['u1', 'u2', 'u3'],
      );
    });

    test('except shares with all except selected and fails closed when empty', () {
      expect(
        StatusAudience.resolve(
          registeredUids: contacts,
          privacySetting: 'except',
          excluded: const ['u2'],
          only: const [],
          blockedIds: const ['blocked'],
        ),
        ['u1', 'u3'],
      );
      expect(
        StatusAudience.resolve(
          registeredUids: contacts,
          privacySetting: 'except',
          excluded: const [],
          only: const [],
          blockedIds: const [],
        ),
        isEmpty,
      );
    });

    test('only shares with selected and fails closed when empty', () {
      expect(
        StatusAudience.resolve(
          registeredUids: contacts,
          privacySetting: 'only',
          excluded: const [],
          only: const ['u1', 'blocked'],
          blockedIds: const ['blocked'],
        ),
        ['u1'],
      );
      expect(
        StatusAudience.resolve(
          registeredUids: contacts,
          privacySetting: 'only',
          excluded: const [],
          only: const [],
          blockedIds: const [],
        ),
        isEmpty,
      );
    });
  });

  group('contact hashing', () {
    test('hashKey is deterministic SHA-256 and hides the number', () {
      final hash = PhoneNormalizer.hashKey('+880 1712-345678');
      expect(
        hash,
        PhoneNormalizer.hashKey('8801712345678'),
      );
      expect(hash, startsWith('sha256:'));
      expect(hash.length, 7 + 64);
      expect(hash.contains('1712345678'), isFalse);
      expect(PhoneNormalizer.hashKey('+++'), '');
      expect(
        PhoneNormalizer.hashKey('+8801712345678'),
        isNot(PhoneNormalizer.hashKey('+8801712345679')),
      );
    });
  });

  test('logout grace is separate and clears', () {
    AppLockState.markUnlocked();
    expect(AppLockState.lastUnlockedAt, isNotNull);
    AppLockState.clearUnlockGrace();
    expect(AppLockState.lastUnlockedAt, isNull);
    AppLockState.setTwoStepEnabled(true);
    expect(AppLockState.twoStepEnabled.value, isTrue);
    AppLockState.reset();
    expect(AppLockState.twoStepEnabled.value, isFalse);
  });

  test('payment sheet never fabricates a recipient bKash number', () {
    final source = File(
      'lib/features/chat/views/widgets/send_payment_sheet.dart',
    ).readAsStringSync();
    expect(source.contains('+8801700000000'), isFalse);
    expect(source.contains('_targetMfsNumber.trim().isEmpty'), isTrue);
    expect(source.contains('No verified'), isTrue);
  });

  test('logout clears all account-scoped stores and grace', () {
    final isar = File('lib/shared/repositories/isar_db.dart').readAsStringSync();
    for (final table in [
      'crmEntrys',
      'quickReplys',
      'freelancerProfiles',
      'invoices',
      'availabilityDays',
      'bookings',
      'timeEntrys',
    ]) {
      expect(isar.contains('isarInstance.$table.clear()'), isTrue, reason: table);
    }
    final auth = File('lib/features/auth/domain/auth_service.dart')
        .readAsStringSync();
    expect(auth.contains('ReminderService.cancelAll()'), isTrue);
    expect(auth.contains('SharedPref.instance.clear()'), isTrue);
    expect(auth.contains('clearPersistence()'), isTrue);
    expect(auth.contains('CrashReporting.clearUser()'), isTrue);
    expect(auth.contains('AppLockState.clearUnlockGrace()'), isTrue);
    expect(auth.contains("Directory('\${docsDir.path}/media')"), isTrue);
    final guard = File('lib/shared/widgets/app_auth_guard.dart')
        .readAsStringSync();
    expect(guard.contains('isPinSet(failClosed: true)'), isTrue);
    expect(guard.contains('if (!_initialized)'), isTrue);
    expect(guard.contains('AppAuthGuard.isSystemAuthenticating = false;'), isTrue);
    expect(guard.contains('AppLockState.twoStepEnabled.addListener'), isTrue);
  });

  test('contact repositories send only hashed phone numbers', () {
    final repo = File(
      'lib/features/home/data/repositories/contact_repository.dart',
    ).readAsStringSync();
    expect(repo.contains('PhoneNormalizer.hashKey'), isTrue);
    expect(repo.contains('registeredByHash'), isTrue);
    final block = File('lib/features/settings/services/block_service.dart')
        .readAsStringSync();
    expect(block.contains('PhoneNormalizer.hashKey'), isTrue);
    final backend = File('backend/server.js').readAsStringSync();
    expect(backend.contains("where('sha256', 'in', chunk)"), isTrue);
    expect(backend.contains('/^sha256:([a-f0-9]{64})\$/i'), isTrue);
  });

  test('release logging, cache clear, FCM listeners and call state are safe', () {
    final mainDart = File('lib/main.dart').readAsStringSync();
    expect(mainDart.contains('if (kReleaseMode)'), isTrue);
    expect(mainDart.contains('debugPrint ='), isTrue);
    final storage = File(
      'lib/features/settings/views/storage_settings_screen.dart',
    ).readAsStringSync();
    expect(storage.contains("Directory('\${docsDir.path}/media')"), isTrue);
    final push = File('lib/shared/repositories/push_notifications.dart')
        .readAsStringSync();
    expect(push.contains('Future<void> dispose() async'), isTrue);
    expect(push.contains('_onTokenRefreshSub?.cancel()'), isTrue);
    final room = File('lib/features/calls/services/room_call_client.dart')
        .readAsStringSync();
    expect(room.contains('int _generation = 0;'), isTrue);
    expect(room.contains('generation != _generation'), isTrue);
    final call = File('lib/features/calls/controllers/call_controller.dart')
        .readAsStringSync();
    expect(call.contains('isTranslationExhausted: false'), isTrue);
    final authRepo = File(
      'lib/features/auth/data/repositories/auth_repository.dart',
    ).readAsStringSync();
    expect(authRepo.contains(r"RegExp(r'^01[3-9]\d{8}$')"), isTrue);
  });

  test('QR uses a real encoder and add-contact links resolve', () {
    final qr = File('lib/features/settings/views/qr_code_screen.dart')
        .readAsStringSync();
    expect(qr.contains('QrImageView'), isTrue);
    expect(qr.contains('_QrCodePainter'), isFalse);
    expect(qr.contains('Random('), isFalse);
    expect(qr.contains('livocal.app/add/'), isTrue);
    final addContactRoutes =
        File('backend/routes/public_profile.js').readAsStringSync();
    expect(addContactRoutes.contains("app.get('/add/:contact'"), isTrue);
    final addContactPage =
        File('backend/pages/add_contact_page.js').readAsStringSync();
    expect(addContactPage.contains('livocal://chat?phone='), isTrue);
    final deepLink =
        File('lib/features/freelancer/services/deep_link_service.dart')
            .readAsStringSync();
    expect(deepLink.contains('PhoneNormalizer.hashKey'), isTrue);
    expect(deepLink.contains("pathSegments.first == 'add'"), isTrue);
    final guest =
        File('lib/features/freelancer/views/guest_call_screen.dart')
            .readAsStringSync();
    expect(guest.contains('isTrustedRoomUrl'), isTrue);
    expect(guest.contains('NavigationDecision.prevent'), isTrue);
  });

  test('room tokens use secure storage, not plaintext SharedPreferences', () {
    final push = File('lib/shared/repositories/push_notifications.dart')
        .readAsStringSync();
    expect(push.contains('RoomTokenStore.writeString'), isTrue);
    expect(push.contains("SharedPref.instance.setString('room_call_"), isFalse);
    final call = File('lib/features/calls/controllers/call_controller.dart')
        .readAsStringSync();
    expect(call.contains('RoomTokenStore.readString'), isTrue);
    expect(call.contains('RoomTokenStore.writeString'), isTrue);
    expect(call.contains("SharedPref.instance.getString('room_call_"), isFalse);
    final auth = File('lib/features/auth/domain/auth_service.dart')
        .readAsStringSync();
    expect(auth.contains('RoomTokenStore.clearAll()'), isTrue);
    expect(
      File('lib/shared/services/room_token_store.dart')
          .readAsStringSync()
          .contains('FlutterSecureStorage'),
      isTrue,
    );
  });

  test('CallKit native end and callback redial are implemented', () {
    final kit = File('lib/features/calls/services/call_kit_service.dart')
        .readAsStringSync();
    expect(kit.contains('_wasProgrammaticEnd'), isTrue);
    expect(kit.contains('onCallEnded?.call(callId)'), isTrue);
    final call = File('lib/features/calls/controllers/call_controller.dart')
        .readAsStringSync();
    expect(call.contains('_redialFromCallKit'), isTrue);
    expect(call.contains('startOutgoingCall('), isTrue);
    expect(call.contains('Native CallKit end for'), isTrue);
  });

  test('disappearing messages keep expiresAt locally and purge media', () {
    final model = File('lib/shared/models/messages.dart').readAsStringSync();
    expect(model.contains('DateTime? expiresAt'), isTrue);
    final db = File('lib/shared/repositories/isar_db.dart').readAsStringSync();
    expect(db.contains('expiresAtLessThan(nowDate)'), isTrue);
    expect(db.contains('_deleteLocalAttachment(localMsg.attachment)'), isTrue);
    expect(db.contains('msg.expiresAt!.isAfter(DateTime.now())'), isTrue);
  });

  test('sensitive screens enable screen protection', () {
    final files = [
      'lib/features/settings/views/two_factor_settings_screen.dart',
      'lib/features/auth/views/two_factor_challenge_screen.dart',
      'lib/features/chat/views/chat_media_viewer_screen.dart',
      'lib/features/freelancer/views/guest_call_screen.dart',
      'lib/features/calls/views/active_call_screen.dart',
      'lib/features/calls/views/incoming_call_screen.dart',
      'lib/features/calls/views/outgoing_call_screen.dart',
    ];
    for (final path in files) {
      final source = File(path).readAsStringSync();
      expect(source.contains('ScreenSecurity.enable()'), isTrue, reason: path);
      expect(source.contains('ScreenSecurity.disable()'), isTrue, reason: path);
    }
    final screen = File('lib/shared/services/screen_security.dart')
        .readAsStringSync();
    expect(screen.contains('_activeScreens'), isTrue);
  });

  test('French localization broken strings are repaired and lock UI localized',
      () {
    final fr = AppStrings.localizedValues['fr']!;
    expect(fr.values.any((v) => v.contains('Infos sur l’application')), isTrue);
    expect(fr.values.any((v) => v.contains('Paramètres d’appel')), isTrue);
    expect(
      fr.values.any(
        (v) => v.contains('Exiger l’authentification biométrique'),
      ),
      isTrue,
    );
    expect(fr.containsKey('appLockedTitle'), isTrue);
    final guard = File('lib/shared/widgets/app_auth_guard.dart')
        .readAsStringSync();
    expect(guard.contains("_lockT(context, 'appLockedTitle')"), isTrue);
    expect(guard.contains("Text('Livocal Locked')"), isFalse);
    expect(guard.contains("'Forgot PIN? Sign out'"), isFalse);
  });

  test('iOS deep links, Face ID usage and privacy manifest exist', () {
    final info = File('ios/Runner/Info.plist').readAsStringSync();
    expect(info.contains('<string>livocal</string>'), isTrue);
    expect(info.contains('NSFaceIDUsageDescription'), isTrue);
    expect(info.contains('<string>voip</string>'), isFalse);
    expect(File('ios/Runner/Runner.entitlements').existsSync(), isTrue);
    expect(File('ios/Runner/PrivacyInfo.xcprivacy').existsSync(), isTrue);
    final pbx = File('ios/Runner.xcodeproj/project.pbxproj').readAsStringSync();
    expect(pbx.contains('CODE_SIGN_ENTITLEMENTS = Runner/Runner.entitlements;'), isTrue);
    expect(pbx.contains('PrivacyInfo.xcprivacy in Resources'), isTrue);
    final publicSiteRoutes =
        File('backend/routes/public_site.js').readAsStringSync();
    expect(
      publicSiteRoutes.contains('/.well-known/apple-app-site-association'),
      isTrue,
    );
  });
}
