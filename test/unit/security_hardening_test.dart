import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:livocal/features/status/services/status_audience.dart';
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
}
