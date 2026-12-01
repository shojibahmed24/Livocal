import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

import 'package:livocal/shared/constants/app_config.dart';
import 'package:livocal/shared/services/app_check_service.dart';

/// Lightweight "app opened" heartbeat for the admin Active Users metric.
///
/// The timestamp is stored in a server-owned `presence` collection, never in
/// the public `users/{uid}` document, so other users cannot read it. Pings are
/// throttled on-device to avoid a write on every resume.
class PresenceService {
  PresenceService._();

  static const Duration _minInterval = Duration(minutes: 5);
  static final Map<String, DateTime> _lastPingByUid = {};

  static Future<void> ping() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null || uid.isEmpty) return;
    final now = DateTime.now();
    final lastPing = _lastPingByUid[uid];
    if (lastPing != null && now.difference(lastPing) < _minInterval) {
      return;
    }
    _lastPingByUid[uid] = now;
    try {
      final token = await FirebaseAuth.instance.currentUser?.getIdToken();
      if (token == null || token.isEmpty) return;
      final headers = await AppCheckService.withAppCheck({
        'Authorization': 'Bearer $token',
        'Content-Type': 'application/json',
        'x-client-platform': defaultTargetPlatform.name,
      });
      await http
          .post(
            Uri.parse(AppConfig.presencePingUrl),
            headers: headers,
            body: '{}',
          )
          .timeout(const Duration(seconds: 5));
    } catch (e) {
      debugPrint('[PresenceService] ping failed: $e');
    }
  }
}
