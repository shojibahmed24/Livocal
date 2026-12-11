import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:livocal/shared/utils/app_localizations.dart';

void main() {
  test('dead Gemini API-key UI path is gone', () {
    final help = File(
      'lib/features/settings/views/help_settings_screen.dart',
    ).readAsStringSync();
    expect(help.contains('faqApiKeyQ'), isFalse);

    final service = File(
      'lib/shared/services/translation_service.dart',
    ).readAsStringSync();
    expect(service.contains('Settings > Gemini'), isFalse);
    expect(service.contains('translationUnavailable'), isTrue);
  });

  test('translationUnavailable is localized for all locales', () {
    for (final lang in AppStrings.supportedLanguages) {
      expect(
        AppStrings.get('translationUnavailable', lang).trim().isNotEmpty,
        isTrue,
      );
    }
  });
}
