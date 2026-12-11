import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

void main() {
  test('Android manifest does not request contact write access', () {
    final manifest = File(
      'android/app/src/main/AndroidManifest.xml',
    ).readAsStringSync();
    expect(manifest.contains('android.permission.WRITE_CONTACTS'), isFalse);
    expect(manifest.contains('android.permission.READ_CONTACTS'), isTrue);
  });
}
