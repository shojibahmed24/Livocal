import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:flutter_callkit_incoming/entities/entities.dart';
import 'package:flutter_callkit_incoming/flutter_callkit_incoming.dart';
import 'package:livocal/shared/services/native_channel.dart';
import 'package:livocal/shared/services/mute_service.dart';
import 'package:livocal/shared/utils/shared_pref.dart';
import 'package:livocal/shared/utils/app_localizations.dart';

class CallKitService {
  static final CallKitService _instance = CallKitService._internal();
  factory CallKitService() => _instance;
  CallKitService._internal();

  StreamSubscription? _callKitSubscription;
  final Map<String, int> _programmaticEnds = {};

  void _markProgrammaticEnd(String callId) {
    _programmaticEnds[callId] = DateTime.now().millisecondsSinceEpoch;
    if (_programmaticEnds.length > 20) {
      final cutoff = DateTime.now().millisecondsSinceEpoch - 10000;
      _programmaticEnds.removeWhere((_, at) => at < cutoff);
    }
  }

  bool _wasProgrammaticEnd(String callId) {
    final now = DateTime.now().millisecondsSinceEpoch;
    final direct = _programmaticEnds[callId] ?? 0;
    final wildcard = _programmaticEnds['*'] ?? 0;
    final directRecent = direct > 0 && now - direct < 2500;
    final wildcardRecent = wildcard > 0 && now - wildcard < 2500;
    if (directRecent) {
      _programmaticEnds.remove(callId);
      return true;
    }
    if (wildcardRecent) {
      _programmaticEnds.remove('*');
      return true;
    }
    return false;
  }

  /// True while the native CallKit incoming UI owns the ring. The in-app
  /// screen uses this to avoid starting a second ringtone at the same time.
  bool _incomingVisible = false;
  bool get isIncomingVisible => _incomingVisible;

  void Function(String callId)? onCallAccepted;
  void Function(String callId)? onCallDeclined;
  void Function(String callId)? onCallTimeout;
  void Function(String callId)? onCallEnded;
  void Function(String callId, Map<String, dynamic>? body)? onCallCallback;

  void init({
    void Function(String callId)? onAccept,
    void Function(String callId)? onDecline,
    void Function(String callId)? onTimeout,
    void Function(String callId)? onEnded,
    void Function(String callId, Map<String, dynamic>? body)? onCallback,
  }) {
    onCallAccepted = onAccept;
    onCallDeclined = onDecline;
    onCallTimeout = onTimeout;
    onCallEnded = onEnded;
    onCallCallback = onCallback;

    _callKitSubscription?.cancel();
    _callKitSubscription =
        FlutterCallkitIncoming.onEvent.listen((CallEvent? event) {
      if (event == null) return;
      final callId = eventCallId(event);
      if (callId == null || callId.isEmpty) return;
      debugPrint('CallKit Event: ${event.eventName} - id: $callId');

      if (event is CallEventActionCallAccept) {
        debugPrint('User accepted call from CallKit: $callId');
        onCallAccepted?.call(callId);
      } else if (event is CallEventActionCallStart) {
        // Android sends this when the user taps the incoming-call
        // notification body (not only the green Accept button).
        debugPrint('Call started from CallKit notification: $callId');
        onCallAccepted?.call(callId);
      } else if (event is CallEventActionCallDecline) {
        debugPrint('User declined call from CallKit: $callId');
        onCallDeclined?.call(callId);
      } else if (event is CallEventActionCallTimeout) {
        debugPrint('Call timed out in CallKit: $callId');
        onCallTimeout?.call(callId);
      } else if (event is CallEventActionCallEnded) {
        if (_wasProgrammaticEnd(callId)) {
          debugPrint('CallKit programmatic end for $callId (ignored)');
          return;
        }
        debugPrint('Call ended from native CallKit UI: $callId');
        onCallEnded?.call(callId);
      } else if (event is CallEventActionCallCallback) {
        debugPrint('Call back tapped from CallKit: $callId');
        onCallCallback?.call(callId, null);
      }
    });
  }

  /// Extracts the call id from the typed CallKit 3.x event model.
  static String? eventCallId(CallEvent? event) {
    if (event is CallEventActionCallAccept) return event.callKitParams.id;
    if (event is CallEventActionCallStart) return event.callKitParams.id;
    if (event is CallEventActionCallDecline) return event.callKitParams.id;
    if (event is CallEventActionCallTimeout) return event.id;
    if (event is CallEventActionCallEnded) return event.callKitParams.id;
    if (event is CallEventActionCallCallback) return event.id;
    return null;
  }

  /// Displays full-screen native incoming call UI (works even when phone is locked or app is in background)
  Future<void> showIncomingCall({
    required String callId,
    required String callerName,
    required String callerPhone,
    String? callerAvatar,
    String? callerId,
    String subtitle = 'Livocal Voice Call • AI Interpreter Active',
  }) async {
    final isMuted = callerId != null &&
        callerId.isNotEmpty &&
        SharedPref.isInitialized &&
        MuteService.isContactMuted(callerId);

    // Complete Mute Suppression: do not pop CallKit UI or notification banner for muted callers
    if (isMuted) {
      debugPrint(
          '[CallKitService] showIncomingCall suppressed for muted caller: $callerId');
      return;
    }

    final customEnabled = callerId != null &&
        callerId.isNotEmpty &&
        SharedPref.isInitialized &&
        (SharedPref.instance.getBool('custom_notif_enabled_$callerId') ??
            false);

    String ringtone = 'livocal_harmony';
    final vibrateMode = customEnabled
        ? (SharedPref.isInitialized
            ? (SharedPref.instance
                    .getString('contact_call_vibrate_$callerId') ??
                SharedPref.instance.getString('notif_call_vibrate') ??
                'Default')
            : 'Default')
        : (SharedPref.isInitialized
            ? (SharedPref.instance.getString('notif_call_vibrate') ?? 'Default')
            : 'Default');

    if (SharedPref.isInitialized) {
      final selectedTone = customEnabled
          ? (SharedPref.instance.getString('contact_call_ringtone_$callerId') ??
              SharedPref.instance.getString('notif_call_ringtone') ??
              'Livocal Harmony (Default)')
          : (SharedPref.instance.getString('notif_call_ringtone') ??
              'Livocal Harmony (Default)');

      final lower = selectedTone.toLowerCase();
      if (lower.contains('classic') || lower.contains('bell')) {
        ringtone = 'classic_bell';
      } else if (lower.contains('digital') || lower.contains('pulse')) {
        ringtone = 'digital_pulse';
      } else if (lower.contains('marimba') || lower.contains('bloom')) {
        ringtone = 'marimba_bloom';
      } else {
        ringtone = 'livocal_harmony';
      }
    }

    final CallKitParams callKitParams = CallKitParams(
      id: callId,
      nameCaller: callerName,
      appName: 'Livocal',
      avatar:
          (callerAvatar != null && callerAvatar.isNotEmpty) ? callerAvatar : '',
      handle: callerPhone,
      type: 0, // 0: Audio Call, 1: Video Call
      duration: 30000,
      missedCallNotification: NotificationParams(
        showNotification: false,
        isShowCallback: false,
        subtitle: AppStrings.current('missedCall'),
        callbackText: AppStrings.current('callBack'),
      ),
      extra: <String, dynamic>{
        'callId': callId,
        'callerId': callerId ?? '',
        'callerName': callerName,
        'callerPhone': callerPhone,
        'callerAvatar': callerAvatar ?? '',
        'vibrateMode': vibrateMode,
      },
      headers: <String, dynamic>{'apiKey': 'LivocalCall'},
      android: AndroidParams(
        isCustomNotification: true,
        isShowLogo: false,
        ringtonePath: ringtone,
        backgroundColor: '#091014',
        actionColor: '#00A884',
        textColor: '#FFFFFF',
        incomingCallNotificationChannelName: isMuted
            ? 'Livocal Muted Calls'
            : (vibrateMode == 'Off'
                ? 'Livocal Incoming Calls (Silent Vibration)'
                : 'Livocal Incoming Calls'),
        missedCallNotificationChannelName: 'Livocal Missed Calls',
        isShowFullLockedScreen: !isMuted,
        textAccept: AppStrings.current('acceptCall'),
        textDecline: AppStrings.current('declineCall'),
      ),
      ios: IOSParams(
        iconName: 'AppIcon',
        handleType: 'generic',
        supportsVideo: false,
        maximumCallGroups: 1,
        maximumCallsPerCallGroup: 1,
        audioSessionMode: 'voiceChat',
        audioSessionActive: !isMuted,
        audioSessionPreferredSampleRate: 44100.0,
        audioSessionPreferredIOBufferDuration: 0.005,
        supportsDTMF: true,
        supportsHolding: false,
        supportsGrouping: false,
        supportsUngrouping: false,
        ringtonePath: isMuted
            ? 'silent.wav'
            : (ringtone.contains('/')
                ? ringtone
                : (ringtone.endsWith('.wav') ? ringtone : '$ringtone.wav')),
      ),
    );

    // Enforce genuine CallKit vibration gating at Android OS level:
    // Mark the native ring visible BEFORE the first await so the in-app
    // incoming screen never starts a second ringtone while CallKit is opening.
    _incomingVisible = true;
    if (vibrateMode == 'Off') {
      await NativeChannel.stopCallkitVibration();
    } else {
      await NativeChannel.cancelVibrationSuppression();
    }

    try {
      await FlutterCallkitIncoming.showCallkitIncoming(callKitParams);
    } catch (e) {
      _incomingVisible = false;
      debugPrint('[CallKitService] showIncomingCall error: $e');
      return;
    }

    if (vibrateMode == 'Off') {
      NativeChannel.stopCallkitVibration();
    }
  }

  /// Displays native missed call notification with "Call back" action
  Future<void> showMissedCallNotification({
    required String callId,
    required String callerName,
    required String callerPhone,
    String? callerAvatar,
  }) async {
    final CallKitParams callKitParams = CallKitParams(
      id: callId,
      nameCaller: callerName,
      appName: 'Livocal',
      avatar:
          (callerAvatar != null && callerAvatar.isNotEmpty) ? callerAvatar : '',
      handle: callerPhone,
      type: 0,
      extra: <String, dynamic>{
        'callId': callId,
        'callerName': callerName,
        'callerPhone': callerPhone,
      },
      missedCallNotification: NotificationParams(
        showNotification: true,
        isShowCallback: true,
        subtitle: AppStrings.current('missedCall'),
        callbackText: AppStrings.current('callBack'),
      ),
      android: const AndroidParams(
        isCustomNotification: true,
        isShowLogo: false,
        ringtonePath: 'system_ringtone_default',
        backgroundColor: '#091014',
        actionColor: '#00A884',
        textColor: '#FFFFFF',
        incomingCallNotificationChannelName: 'Livocal Incoming Calls',
        missedCallNotificationChannelName: 'Livocal Missed Calls',
        isShowFullLockedScreen: true,
      ),
    );

    try {
      await FlutterCallkitIncoming.showMissCallNotification(callKitParams);
    } catch (e) {
      debugPrint('[CallKitService] showMissCallNotification error: $e');
    }
  }

  /// Dismisses native call screen when answered or hung up
  Future<void> endCall(String callId) async {
    _markProgrammaticEnd(callId);
    _incomingVisible = false;
    NativeChannel.cancelVibrationSuppression();
    try {
      await FlutterCallkitIncoming.endCall(callId);
    } catch (e) {
      debugPrint('[CallKitService] endCall suppressed in test/headless: $e');
    }
  }

  /// Dismisses all ongoing CallKit notifications
  Future<void> endAllCalls() async {
    _markProgrammaticEnd('*');
    _incomingVisible = false;
    NativeChannel.cancelVibrationSuppression();
    try {
      await FlutterCallkitIncoming.endAllCalls();
    } catch (e) {
      debugPrint(
          '[CallKitService] endAllCalls suppressed in test/headless: $e');
    }
  }

  void dispose() {
    _callKitSubscription?.cancel();
    _callKitSubscription = null;
  }
}
