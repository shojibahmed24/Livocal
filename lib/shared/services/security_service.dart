import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

/// Native root/Magisk detection. This is a warning signal, not a hard block:
/// false positives on custom ROMs would otherwise lock out legitimate users.
class SecurityService {
  SecurityService._();

  static const MethodChannel _channel =
      MethodChannel('com.livocal.app/security');

  static Future<bool> isRooted() async {
    if (defaultTargetPlatform != TargetPlatform.android) return false;
    try {
      return await _channel.invokeMethod<bool>('isRooted') ?? false;
    } catch (e) {
      debugPrint('[Security] root check failed: $e');
      return false;
    }
  }
}
