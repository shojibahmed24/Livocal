import 'package:flutter_test/flutter_test.dart';
import 'package:livocal/shared/utils/app_localizations.dart';

void main() {
  const locales = ['en', 'bn', 'hi', 'ar', 'es', 'fr', 'de'];
  const comingSoonTokens = {
    'en': 'soon',
    'bn': 'শীঘ্রই',
    'hi': 'जल्द',
    'ar': 'قريبًا',
    'es': 'próximamente',
    'fr': 'bientôt',
    'de': 'bald',
  };

  test('translationNotSupportedForLanguage announces coming soon per locale',
      () {
    for (final lang in locales) {
      final text = AppStrings.get('translationNotSupportedForLanguage', lang);
      expect(text, isNot(equals('translationNotSupportedForLanguage')));
      expect(
        text.contains(comingSoonTokens[lang]!),
        isTrue,
        reason: '$lang copy must include the localized coming-soon token: $text',
      );
    }
  });

  test('translationComingSoon is localized and non-empty in every locale', () {
    for (final lang in locales) {
      final text = AppStrings.get('translationComingSoon', lang);
      expect(text, isNot(equals('translationComingSoon')));
      expect(text.trim(), isNotEmpty, reason: '$lang must be localized');
    }
  });

  test('no localized value exposes Gemini provider branding', () {
    for (final lang in locales) {
      final values = AppStrings.localizedValues[lang];
      expect(values, isNotNull, reason: '$lang values must exist');
      for (final entry in values!.entries) {
        final value = entry.value;
        expect(
          value.toLowerCase().contains('gemini') ||
              value.contains('জেমিনি') ||
              value.contains('جيميني') ||
              value.contains('जेमिनी'),
          isFalse,
          reason: '$lang.${entry.key} still exposes provider branding: $value',
        );
      }
    }
  });

  test('privacy disclosures list Soniox.ai in every locale', () {
    const privacyKeys = {'privacyPrinciplesBody', 'transportEncryptionBody'};
    for (final lang in locales) {
      final values = AppStrings.localizedValues[lang];
      expect(values, isNotNull, reason: '$lang values must exist');
      for (final key in privacyKeys) {
        final value = values![key];
        expect(value, isNotNull, reason: '$lang.$key must exist');
        expect(
          value!.contains('Soniox.ai'),
          isTrue,
          reason: '$lang.$key must disclose Soniox.ai: $value',
        );
        expect(
          value.contains('Google Live Translate') && value.contains('Palabra.ai'),
          isTrue,
          reason: '$lang.$key must keep the existing provider disclosures: $value',
        );
      }
    }
  });
}
