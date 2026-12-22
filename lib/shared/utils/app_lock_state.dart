import 'package:flutter/foundation.dart';

/// Process-wide app-lock state shared by the auth guard, logout, and settings.
class AppLockState {
  AppLockState._();

  /// Updated whenever the PIN is enabled/disabled so the guard never keeps a
  /// stale state after settings change.
  static final ValueNotifier<bool> twoStepEnabled =
      ValueNotifier<bool>(false);

  /// Short grace window after a successful unlock. Cleared on logout.
  static DateTime? lastUnlockedAt;

  static void markUnlocked() {
    lastUnlockedAt = DateTime.now();
  }

  static void clearUnlockGrace() {
    lastUnlockedAt = null;
  }

  static void setTwoStepEnabled(bool enabled) {
    if (twoStepEnabled.value != enabled) {
      twoStepEnabled.value = enabled;
    }
  }

  static void reset() {
    clearUnlockGrace();
    setTwoStepEnabled(false);
  }
}
