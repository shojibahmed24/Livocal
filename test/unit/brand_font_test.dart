import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:livocal/theme/text_theme.dart';

void main() {
  test('Noto Sans Bengali is declared as a bundled fallback font', () {
    final pubspec = File('pubspec.yaml').readAsStringSync();
    expect(pubspec.contains('family: NotoSansBengali'), isTrue);
    expect(
      pubspec.contains('assets/fonts/NotoSansBengali-Regular.ttf'),
      isTrue,
    );
    expect(pubspec.contains('NotoSansBengali-Bold.ttf'), isTrue);
    expect(File('assets/fonts/NotoSansBengali-Regular.ttf').existsSync(), isTrue);
    expect(File('assets/fonts/NotoSansBengali-Bold.ttf').existsSync(), isTrue);
    expect(CustomTextTheme.bengali, 'NotoSansBengali');
  });

  test('light and dark themes request the Bengali fallback', () {
    final theme = File('lib/theme/theme.dart').readAsStringSync();
    expect(
      'fontFamilyFallback'.allMatches(theme).length,
      greaterThanOrEqualTo(2),
    );
    expect(theme.contains('CustomTextTheme.bengali'), isTrue);
  });
}
