import 'package:flutter_test/flutter_test.dart';
import 'package:livocal/shared/utils/phone_normalizer.dart';

void main() {
  group('PhoneNormalizer.parse', () {
    test('Bangladesh number with trunk zero resolves to E.164', () {
      final parts = PhoneNormalizer.parse(
        countryCode: '880',
        input: '01712-345678',
      );
      expect(parts, isNotNull);
      expect(parts!.e164, '+8801712345678');
      expect(parts.code, '+880');
      expect(parts.number, '1712345678');
    });

    test('national number without zero resolves the same', () {
      final parts = PhoneNormalizer.parse(
        countryCode: '880',
        input: '1712345678',
      );
      expect(parts!.e164, '+8801712345678');
    });

    test('dial code typed by hand resolves the same', () {
      expect(
        PhoneNormalizer.parse(countryCode: '880', input: '8801712345678')!.e164,
        '+8801712345678',
      );
    });

    test('pasted international number with a duplicate trunk zero', () {
      // The exact string the old confirm dialog showed: +880 01712-345678
      expect(
        PhoneNormalizer.parse(countryCode: '880', input: '+880 01712-345678')!
            .e164,
        '+8801712345678',
      );
      expect(
        PhoneNormalizer.parse(countryCode: '880', input: '+88001712345678')!
            .e164,
        '+8801712345678',
      );
    });

    test('formatted national input with spaces and brackets', () {
      expect(
        PhoneNormalizer.parse(countryCode: '880', input: '(01712) 345 678')!
            .e164,
        '+8801712345678',
      );
    });

    test('pasted foreign number keeps its own dial code', () {
      final parts = PhoneNormalizer.parse(
        countryCode: '880',
        input: '+1 415 555 2671',
      );
      expect(parts!.e164, '+14155552671');
      expect(parts.number, '14155552671');
    });

    test('US number typed with the wrong trunk zero still parses', () {
      expect(
        PhoneNormalizer.parse(countryCode: '1', input: '14155552671')!.e164,
        '+14155552671',
      );
      expect(
        PhoneNormalizer.parse(countryCode: '1', input: '4155552671')!.e164,
        '+14155552671',
      );
    });

    test('rejects empty, letters and too short input', () {
      expect(PhoneNormalizer.parse(countryCode: '880', input: ''), isNull);
      expect(PhoneNormalizer.parse(countryCode: '880', input: '   '), isNull);
      expect(PhoneNormalizer.parse(countryCode: '880', input: 'abc'), isNull);
      expect(PhoneNormalizer.parse(countryCode: '880', input: '0175'), isNull);
      expect(
          PhoneNormalizer.parse(countryCode: '', input: '01712345678'), isNull);
    });

    test('rejects numbers longer than E.164 allows', () {
      expect(
        PhoneNormalizer.parse(
          countryCode: '880',
          input: '17123456781234567890',
        ),
        isNull,
      );
    });
  });

  group('PhoneNormalizer.matchKeys', () {
    test('covers every stored form of a Bangladesh number', () {
      final keys = PhoneNormalizer.matchKeys('+8801712345678');
      expect(keys, contains('+8801712345678'));
      expect(keys, contains('8801712345678'));
      expect(keys, contains('01712345678'));
      expect(keys, contains('1712345678'));
    });

    test('national input and international input share keys', () {
      final national = PhoneNormalizer.matchKeys('01712345678');
      final international = PhoneNormalizer.matchKeys('+8801712345678');
      expect(national.intersection(international), isNotEmpty);
    });

    test('matchKeys of an empty string is empty', () {
      expect(PhoneNormalizer.matchKeys(''), isEmpty);
    });
  });

  group('PhoneNormalizer.isSyntheticId', () {
    test('dialed placeholders with a plus are synthetic', () {
      expect(
        PhoneNormalizer.isSyntheticId('phone_+8801712345678'),
        isTrue,
      );
    });

    test('real OTP account uids are not synthetic', () {
      expect(
        PhoneNormalizer.isSyntheticId('phone_8801712345678'),
        isFalse,
      );
      expect(PhoneNormalizer.isSyntheticId('uid123'), isFalse);
    });
  });

  group('PhoneNormalizer.sameNumber and formatDisplay', () {
    test('leading zero and plain international are the same person', () {
      expect(
        PhoneNormalizer.sameNumber('01712345678', '+8801712345678'),
        isTrue,
      );
      expect(
        PhoneNormalizer.sameNumber('01712345678', '+8801888000000'),
        isFalse,
      );
    });

    test('display keeps the dial code separated', () {
      expect(
        PhoneNormalizer.formatDisplay('+8801712345678'),
        '+880 1712345678',
      );
      expect(
        PhoneNormalizer.formatDisplay('+14155552671'),
        '+1 4155552671',
      );
      expect(PhoneNormalizer.formatDisplay('01712345678'), '01712345678');
    });
  });
}
