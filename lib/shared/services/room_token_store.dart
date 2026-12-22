import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:livocal/shared/utils/shared_pref.dart';

/// Stores short-lived host/guest room URLs (which contain signed join tokens)
/// in the platform keystore/keychain instead of plaintext SharedPreferences.
///
/// Legacy plaintext entries are migrated on first read and removed from prefs.
class RoomTokenStore {
  RoomTokenStore._();

  static const _secureStorage = FlutterSecureStorage(
    aOptions: AndroidOptions(resetOnError: true, migrateWithBackup: true),
  );

  static Future<String> readString(String key) async {
    try {
      final secure = await _secureStorage.read(key: key);
      if (secure != null) {
        await _removeLegacy(key);
        return secure;
      }
    } catch (e) {
      debugPrint('[RoomTokenStore] secure read failed: $e');
    }
    try {
      if (!SharedPref.isInitialized) return '';
      final legacy = SharedPref.instance.getString(key) ?? '';
      if (legacy.isNotEmpty) {
        try {
          await _secureStorage.write(key: key, value: legacy);
        } catch (e) {
          debugPrint('[RoomTokenStore] legacy migration write failed: $e');
        }
        await _removeLegacy(key);
      }
      return legacy;
    } catch (e) {
      return '';
    }
  }

  static Future<void> writeString(String key, String value) async {
    try {
      await _secureStorage.write(key: key, value: value);
    } catch (e) {
      debugPrint('[RoomTokenStore] secure write failed: $e');
    }
    await _removeLegacy(key);
  }

  static Future<void> clearAll() async {
    const keys = [
      'room_call_pending_url',
      'room_call_pending_guest',
      'room_call_pending_name',
      'room_call_pending_guestname',
      'room_call_pending_id',
    ];
    for (final key in keys) {
      try {
        await _secureStorage.delete(key: key);
      } catch (_) {}
      await _removeLegacy(key);
    }
    try {
      final all = await _secureStorage.readAll();
      for (final key in all.keys.toList()) {
        if (key.startsWith('room_call_url_') ||
            key.startsWith('room_call_guest_') ||
            key.startsWith('room_call_name_') ||
            key.startsWith('room_call_guestname_')) {
          await _secureStorage.delete(key: key);
        }
      }
    } catch (_) {}
  }

  static Future<void> _removeLegacy(String key) async {
    try {
      if (SharedPref.isInitialized &&
          SharedPref.instance.containsKey(key)) {
        await SharedPref.instance.remove(key);
      }
    } catch (_) {}
  }
}
