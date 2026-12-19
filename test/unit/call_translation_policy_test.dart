import 'package:flutter_test/flutter_test.dart';
import 'package:livocal/features/calls/services/call_translation_policy.dart';

void main() {
  group('canTranslatePair', () {
    test('rejects two variants of the same language family', () {
      expect(canTranslatePair('bn', 'bn-IN', supports: (_) => true), isFalse);
    });

    test('requires both languages to be supported', () {
      expect(canTranslatePair('bn', 'en', supports: (c) => c == 'en'), isFalse);
      expect(canTranslatePair('bn', 'en', supports: (c) => c == 'bn'), isFalse);
    });

    test('returns true when different languages are both supported', () {
      expect(
        canTranslatePair('bn', 'en', supports: (c) => c == 'bn' || c == 'en'),
        isTrue,
      );
    });

    test('uses TranslationCapabilities offline fallback by default', () {
      expect(canTranslatePair('bn', 'en'), isTrue);
      expect(canTranslatePair('as', 'bn'), isFalse);
    });
  });

  group('shouldTranslateCall', () {
    test('returns false when translation was not requested', () {
      expect(
        shouldTranslateCall(
          requested: false,
          myLang: 'bn',
          peerLang: 'en',
          supports: (_) => true,
        ),
        isFalse,
      );
    });

    test('returns true when requested and the pair is supported', () {
      expect(
        shouldTranslateCall(
          requested: true,
          myLang: 'bn',
          peerLang: 'en',
          supports: (c) => c == 'bn' || c == 'en',
        ),
        isTrue,
      );
    });

    test('returns false when requested but the pair is not supported', () {
      expect(
        shouldTranslateCall(
          requested: true,
          myLang: 'bn',
          peerLang: 'en',
          supports: (c) => c == 'en',
        ),
        isFalse,
      );
    });
  });
}
