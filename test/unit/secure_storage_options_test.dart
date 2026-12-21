import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

void main() {
  test('secure storage skips the legacy EncryptedSharedPreferences probe', () {
    const files = [
      'lib/shared/utils/secure_pin_service.dart',
      'lib/shared/services/device_fingerprint_service.dart',
      'lib/features/calls/services/gemini_live_translator.dart',
    ];
    for (final path in files) {
      final source = File(path).readAsStringSync();
      expect(
        source.contains(
          'AndroidOptions(resetOnError: true, migrateWithBackup: true)',
        ),
        isTrue,
        reason: '$path must opt into backup migration and skip legacy Tink probe',
      );
    }
  });
}
