import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:livocal/features/calls/models/call_language.dart';
import 'package:livocal/features/calls/repositories/call_repository.dart';
import 'package:livocal/shared/utils/shared_pref.dart';

void main() {
  setUpAll(() async {
    TestWidgetsFlutterBinding.ensureInitialized();
    SharedPreferences.setMockInitialValues({});
    await SharedPref.init();
  });

  group('CallLanguageRegistry Tests', () {
    test('Default registry contains Bengali and English', () {
      final bn = CallLanguageRegistry.fromCode('bn');
      final en = CallLanguageRegistry.fromCode('en');

      expect(bn.code, equals('bn'));
      expect(bn.nativeName, equals('বাংলা'));
      expect(en.code, equals('en'));
      expect(en.nativeName, equals('English'));
    });

    test('Supported languages list is not empty and codes are unique', () {
      const all = CallLanguageRegistry.allLanguages;
      expect(all, isNotEmpty);

      final codes = all.map((l) => l.code).toSet();
      expect(codes.length, equals(all.length));
    });

    test('Language inference correctly detects Bengali names', () {
      final lang =
          CallRepository.inferPeerLanguageCode('user_123', 'হাসান মাহমুদ');
      expect(lang, equals('bn'));
    });

    test('Language inference falls back to English for unknown names', () {
      final lang = CallRepository.inferPeerLanguageCode('user_456', 'John Doe');
      expect(lang, equals('en'));
    });

    test('Translatable languages exclude direct-voice-only codes', () {
      final codes =
          CallLanguageRegistry.translatableLanguages.map((l) => l.code).toSet();
      expect(codes.length, equals(72));
      for (final code in const ['as', 'or', 'ps', 'yo']) {
        expect(codes.contains(code), isFalse, reason: '$code is direct-only');
      }
      expect(
        codes.length + CallLanguageRegistry.directVoiceOnlyCodes.length,
        equals(CallLanguageRegistry.allLanguages.length),
      );
    });

    test('Same language family is a direct call, different translates', () {
      expect(CallRepository.resolveCallTranslation('bn', 'bn-IN'), isFalse);
      expect(CallRepository.resolveCallTranslation('zh', 'zh-TW'), isFalse);
      expect(CallRepository.resolveCallTranslation('pt', 'pt-PT'), isFalse);
      expect(CallRepository.resolveCallTranslation('en', 'en'), isFalse);
      expect(CallRepository.resolveCallTranslation('bn', 'en'), isTrue);
      expect(CallRepository.resolveCallTranslation('hi', 'ar'), isTrue);
    });

    test('Peer settings do not translate across the same family', () {
      final settings = CallRepository.getPeerTranslationSettings(
        peerId: 'user_789',
        peerName: 'Same Language',
        explicitMyLang: 'bn',
        explicitPeerLang: 'bn-IN',
      );
      expect(settings.isSameLanguage, isTrue);
      expect(settings.isEffectivelyTranslated, isFalse);
    });

    test('Explicit spoken language persists locally', () async {
      await CallRepository.setMyLanguageCode('bn', isExplicit: true);
      expect(CallRepository.hasExplicitLanguage(), isTrue);
      expect(CallRepository.getMyLanguageCode(), 'bn');
    });

    test('Unsupported saved languages require setup', () async {
      await CallRepository.setMyLanguageCode('as', isExplicit: true);
      expect(CallRepository.needsSpokenLanguageSetup(), isTrue);
      expect(CallRepository.isTranslatableLanguage('as'), isFalse);
      expect(CallRepository.isTranslatableLanguage('bn-IN'), isTrue);

      await CallRepository.setMyLanguageCode('bn', isExplicit: true);
      expect(CallRepository.needsSpokenLanguageSetup(), isFalse);
    });

    test('Gemini target codes follow the documented mapping', () {
      expect(CallLanguageRegistry.fromCode('zh').geminiCode, 'zh-Hans');
      expect(CallLanguageRegistry.fromCode('zh-TW').geminiCode, 'zh-Hant');
      expect(CallLanguageRegistry.fromCode('pt').geminiCode, 'pt-BR');
      expect(CallLanguageRegistry.fromCode('pt-PT').geminiCode, 'pt-PT');
      expect(CallLanguageRegistry.fromCode('tl').geminiCode, 'fil');
      expect(CallLanguageRegistry.fromCode('no').geminiCode, 'no');
      expect(CallLanguageRegistry.fromCode('bn-IN').geminiCode, 'bn');
      expect(CallLanguageRegistry.fromCode('as').geminiCode, '');
      expect(CallLanguageRegistry.fromCode('yo').geminiCode, '');
    });

    test('Device/legacy aliases resolve to canonical app codes', () {
      expect(CallLanguageRegistry.normalizeCode('fil'), 'tl');
      expect(CallLanguageRegistry.normalizeCode('nb'), 'no');
      expect(CallLanguageRegistry.normalizeCode('iw'), 'he');
      expect(CallLanguageRegistry.normalizeCode('in'), 'id');
      expect(CallLanguageRegistry.fromCode('fil').code, 'tl');
      expect(CallLanguageRegistry.fromCode('nb').code, 'no');
      expect(CallLanguageRegistry.fromCode('iw').code, 'he');
      expect(CallLanguageRegistry.fromCode('in').code, 'id');
      expect(CallLanguageRegistry.fromCode('zh-Hant').code, 'zh-TW');
      expect(CallLanguageRegistry.fromCode('pt-BR').code, 'pt');
      expect(CallLanguageRegistry.fromCode('bn-BD').code, 'bn');
    });
  });
}
