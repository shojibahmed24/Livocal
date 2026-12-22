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

  test('MainActivity is not forced over the lock screen', () {
    final manifest = File(
      'android/app/src/main/AndroidManifest.xml',
    ).readAsStringSync();
    for (final attr in [
      'android:showWhenLocked="true"',
      'android:turnScreenOn="true"',
      'android:showOnLockScreen="true"',
      'android:inheritShowWhenLocked="true"',
    ]) {
      expect(manifest.contains(attr), isFalse, reason: attr);
    }
    final activity = File(
      'android/app/src/main/kotlin/com/livocal/app/MainActivity.kt',
    ).readAsStringSync();
    expect(activity.contains('setShowWhenLocked'), isFalse);
    expect(activity.contains('setTurnScreenOn'), isFalse);
    expect(activity.contains('FLAG_SHOW_WHEN_LOCKED'), isFalse);
    expect(activity.contains('FLAG_TURN_SCREEN_ON'), isFalse);

    final nativeBridge = File(
      'android/app/src/main/kotlin/com/livocal/app/NativeBridgePlugin.kt',
    ).readAsStringSync();
    expect(nativeBridge.contains('Notification.VISIBILITY_PUBLIC'), isFalse);
  });
}
