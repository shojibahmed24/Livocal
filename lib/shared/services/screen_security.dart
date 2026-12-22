import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:livocal/shared/utils/shared_pref.dart';

/// Android `FLAG_SECURE`: blocks screenshots, screen recording and hides the
/// app-switcher preview while enabled. Used on sensitive screens (OTP, chat,
/// media viewer). No-op on platforms without the channel.
class ScreenSecurity {
  ScreenSecurity._();

  static const MethodChannel _channel =
      MethodChannel('com.livocal.app/secure_screen');

  static const String prefAllowScreenshots = 'allow_screenshots';
  static int _activeScreens = 0;

  static bool get _screenshotsAllowed =>
      SharedPref.instance.getBool(prefAllowScreenshots) ?? false;

  static Future<void> enable() async {
    if (kIsWeb || defaultTargetPlatform != TargetPlatform.android) return;
    // User explicitly allowed screenshots (debugging): keep FLAG_SECURE off.
    if (_screenshotsAllowed) {
      await _apply(false);
      return;
    }
    _activeScreens += 1;
    if (_activeScreens == 1) {
      await _apply(true);
    }
  }

  static Future<void> disable() async {
    if (kIsWeb || defaultTargetPlatform != TargetPlatform.android) return;
    if (_activeScreens > 0) {
      _activeScreens -= 1;
    }
    if (_activeScreens == 0) {
      await _apply(false);
    }
  }

  static Future<void> _apply(bool enabled) async {
    try {
      await _channel.invokeMethod(enabled ? 'enable' : 'disable');
    } catch (e) {
      debugPrint('[ScreenSecurity] ${enabled ? 'enable' : 'disable'} failed: $e');
    }
  }
}
