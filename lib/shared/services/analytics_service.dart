import 'dart:async';

import 'package:firebase_analytics/firebase_analytics.dart';
import 'package:flutter/foundation.dart';

/// Thin wrapper so product events are never allowed to break a user flow.
class AnalyticsService {
  AnalyticsService._();

  static FirebaseAnalytics? _analytics;
  static bool _ready = false;

  static Future<void> init() async {
    if (_ready) return;
    _ready = true;
    try {
      _analytics = FirebaseAnalytics.instance;
      await _analytics!.setAnalyticsCollectionEnabled(!kDebugMode);
    } catch (e) {
      debugPrint('[Analytics] init skipped: $e');
      _analytics = null;
    }
  }

  static void log(String name, [Map<String, Object>? parameters]) {
    final analytics = _analytics;
    if (analytics == null) return;
    unawaited(
      analytics
          .logEvent(name: name, parameters: parameters)
          .catchError((Object e) {
        debugPrint('[Analytics] $name failed: $e');
      }),
    );
  }
}
