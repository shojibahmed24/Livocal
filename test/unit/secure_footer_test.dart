import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:livocal/shared/utils/app_localizations.dart';

void main() {
  test('secure footer uses a short localized one-line note', () {
    final source = File('lib/features/home/views/base.dart').readAsStringSync();
    expect(source.contains('secureFooterNote'), isTrue);
    expect(source.contains('maxLines: 1'), isTrue);
    expect(
      source.contains('Your personal messages are '),
      isFalse,
      reason: 'the old two-line hardcoded sentence must be gone',
    );

    for (final lang in AppStrings.supportedLanguages) {
      final text = AppStrings.get('secureFooterNote', lang);
      expect(text.trim().isNotEmpty, isTrue, reason: '$lang missing note');
      expect(
        text.length,
        lessThanOrEqualTo(45),
        reason: '$lang note is too long for one line: $text',
      );
    }
  });
}
