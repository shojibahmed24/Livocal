import 'dart:async';
import 'dart:convert';
import 'dart:ui' as ui;
import 'package:flutter/widgets.dart';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart';
import 'package:livocal/shared/repositories/firebase_firestore.dart';
import 'package:livocal/shared/utils/abc.dart';
import 'package:livocal/shared/utils/shared_pref.dart';

import 'package:livocal/features/settings/services/block_service.dart';
import 'package:livocal/shared/services/mute_service.dart';
import 'package:livocal/shared/services/room_token_store.dart';
import '../../features/chat/models/message.dart';
import '../../features/calls/services/call_kit_service.dart';
import '../../features/calls/services/gemini_live_translator.dart';
import '../../features/calls/services/ringtone_manager.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:livocal/shared/repositories/isar_db.dart';
import 'package:livocal/shared/constants/app_config.dart';
import 'package:livocal/shared/services/app_check_service.dart';
import '../../firebase_options.dart';

final pushNotificationsRepoProvider = Provider(
  (ref) => PushNotificationsRepo(FirebaseMessaging.instance, ref),
);

class PushNotificationsRepo {
  final FirebaseMessaging instance;
  final Ref ref;

  PushNotificationsRepo(this.instance, this.ref);

  Future<void> Function(Map<String, dynamic> data)? _onRoomIncomingCall;
  StreamSubscription<RemoteMessage>? _onMessageOpenedSub;
  StreamSubscription<RemoteMessage>? _onMessageSub;
  StreamSubscription<String>? _onTokenRefreshSub;

  /// Removes FCM listeners so a logout/login cycle cannot stack handlers.
  Future<void> dispose() async {
    await _onMessageOpenedSub?.cancel();
    _onMessageOpenedSub = null;
    await _onMessageSub?.cancel();
    _onMessageSub = null;
    await _onTokenRefreshSub?.cancel();
    _onTokenRefreshSub = null;
  }

  /// Shows the OS notification prompt (Android 13+ / iOS).
  Future<void> requestPermissionNow() async {
    try {
      await instance.requestPermission(
        alert: true,
        announcement: false,
        badge: true,
        carPlay: false,
        criticalAlert: false,
        provisional: false,
        sound: true,
      );
    } catch (e, st) {
      debugPrint('[PushNotificationsRepo] requestPermission error: $e\n$st');
    }
  }

  Future<void> init({
    required Future<void> Function(RemoteMessage) onMessageOpenedApp,
    bool requestPermission = true,
    Future<void> Function(Map<String, dynamic> data)? onRoomIncomingCall,
  }) async {
    _onRoomIncomingCall = onRoomIncomingCall;
    if (requestPermission) {
      await requestPermissionNow();
    }

    await dispose();
    FirebaseMessaging.onBackgroundMessage(firebaseMessagingBackgroundHandler);
    _onMessageOpenedSub =
        FirebaseMessaging.onMessageOpenedApp.listen(onMessageOpenedApp);
    _onMessageSub = FirebaseMessaging.onMessage.listen((RemoteMessage message) {
      debugPrint(
          '[PushNotificationsRepo] Foreground notification received: ${message.data}');
      if (message.data['type'] == 'ROOM_INCOMING_CALL') {
        // Foreground: use the same in-app incoming screen as an app-to-app
        // call. Background/killed still falls back to CallKit below.
        final handler = _onRoomIncomingCall;
        if (handler != null) {
          unawaited(handler(message.data));
        } else {
          _showRoomIncomingCall(message.data);
        }
        return;
      }
      final contactId = message.data['authorId'] as String? ??
          message.data['senderId'] as String? ??
          message.data['callerId'] as String?;
      if (contactId != null && BlockService.isBlocked(contactId)) {
        debugPrint(
            '[PushNotificationsRepo] Suppressing foreground notification from blocked contact: $contactId');
        return;
      }
      if (contactId != null &&
          SharedPref.isInitialized &&
          MuteService.isContactMuted(contactId)) {
        debugPrint(
            '[PushNotificationsRepo] Suppressing foreground notification tone for muted contact: $contactId');
        return;
      }
      if (message.data['type'] != 'INCOMING_CALL') {
        RingtoneManager().playMessageNotificationTone(contactId: contactId);
      }
    });
    _onTokenRefreshSub =
        instance.onTokenRefresh.listen((token) => handleTokenRefresh(token, ref));

    try {
      final initialToken = await instance.getToken();
      if (initialToken != null && initialToken.isNotEmpty) {
        handleTokenRefresh(initialToken, ref);
      }
    } catch (e, st) {
      debugPrint('[PushNotificationsRepo] getToken error: $e\n$st');
    }
  }

  Future<void> sendPushNotification(Message message) async {
    final String url = AppConfig.chatNotifyMessageUrl;
    final idToken = await GeminiLiveTranslator.getAuthToken();
    final Map<String, String> headers = await AppCheckService.withAppCheck({
      "Content-Type": "application/json",
      if (idToken != null) "Authorization": "Bearer $idToken",
    });

    String messageContent = message.content;
    if (message.attachment != null) {
      messageContent = "Sent an attachment";
    }

    final user = getCurrentUser();
    if (user == null) return;

    // Security & Privacy: Only pass recipient ID, message details, and author ID.
    // The backend uses Admin SDK to lookup recipient's private FCM token and strictly enforces recipient-configured notification priority & mute preferences.
    final String messageJson = jsonEncode(
      {
        'receiverId': message.receiverId,
        'messageId': message.id,
        'messageContent': messageContent,
        'authorId': user.id,
        if (message.expiresAt != null)
          'expiresAt': message.expiresAt!.millisecondsSinceEpoch.toString(),
      },
    );

    try {
      final res = await post(
        Uri.parse(url),
        headers: headers,
        body: messageJson,
      );
      if (res.statusCode != 200) {
        debugPrint(
            '[PushNotificationsRepo] push notification returned status ${res.statusCode}: ${res.body}');
      }
    } catch (e) {
      debugPrint(
          '[PushNotificationsRepo] sendPushNotification failed for msg ${message.id}: $e');
    }
  }

  static Future<void> sendDeleteMessagePush({
    required String receiverId,
    required String messageId,
  }) async {
    final url = AppConfig.deleteMessageNotifyUrl;
    final idToken = await GeminiLiveTranslator.getAuthToken();
    try {
      await post(
        Uri.parse(url),
        headers: await AppCheckService.withAppCheck({
          'Content-Type': 'application/json',
          if (idToken != null) 'Authorization': 'Bearer $idToken',
        }),
        body: jsonEncode({
          'receiverId': receiverId,
          'messageId': messageId,
        }),
      );
    } catch (e) {
      debugPrint('[PushNotificationsRepo] sendDeleteMessagePush error: $e');
    }
  }
}

/// Stores the host-room URL for this call and shows the native incoming-call
/// screen. Called from both the foreground listener and the background
/// isolate so a browser buyer always rings the freelancer's phone.
Future<void> _showRoomIncomingCall(Map<String, dynamic> data) async {
  final callId = (data['callId'] ?? '').toString();
  final roomUrl = (data['roomUrl'] ?? '').toString();
  if (callId.isEmpty || roomUrl.isEmpty) {
    debugPrint('[PushNotificationsRepo] ROOM_INCOMING_CALL missing callId/url');
    return;
  }
  try {
    final guestUrl = (data['guestUrl'] ?? '').toString();
    final hostName = (data['hostName'] ?? 'Livocal').toString();
    final guestName = (data['guestName'] ?? '').toString();
    await RoomTokenStore.writeString('room_call_url_$callId', roomUrl);
    await RoomTokenStore.writeString('room_call_guest_$callId', guestUrl);
    await RoomTokenStore.writeString('room_call_name_$callId', hostName);
    await RoomTokenStore.writeString(
        'room_call_guestname_$callId', guestName);
    // The CallKit accept event can arrive with a different id on some OEMs.
    // Keep the latest room as a fallback so accepting still opens it.
    await RoomTokenStore.writeString('room_call_pending_url', roomUrl);
    await RoomTokenStore.writeString('room_call_pending_guest', guestUrl);
    await RoomTokenStore.writeString('room_call_pending_name', hostName);
    await RoomTokenStore.writeString(
        'room_call_pending_guestname', guestName);
    await RoomTokenStore.writeString('room_call_pending_id', callId);
  } catch (e) {
    debugPrint('[PushNotificationsRepo] room call cache error: $e');
  }

  try {
    await CallKitService().showIncomingCall(
      callId: callId,
      callerName: (data['guestName'] ?? 'Browser guest').toString(),
      callerPhone: 'Browser',
      subtitle: 'Guest call from your profile',
    );
  } catch (e, st) {
    debugPrint('[PushNotificationsRepo] room CallKit show error: $e\n$st');
  }
}

@pragma('vm:entry-point')
Future<void> firebaseMessagingBackgroundHandler(RemoteMessage message) async {
  WidgetsFlutterBinding.ensureInitialized();
  try {
    ui.DartPluginRegistrant.ensureInitialized();
  } catch (e) {
    debugPrint('[PushNotificationsRepo] plugin registrant error: $e');
  }
  try {
    await Firebase.initializeApp(
      options: DefaultFirebaseOptions.currentPlatform,
    );
  } catch (e) {
    debugPrint(
        '[PushNotificationsRepo] Background Firebase.initializeApp error: $e');
  }

  try {
    await SharedPref.init();
  } catch (e) {
    debugPrint('[PushNotificationsRepo] Background SharedPref.init error: $e');
  }

  final data = message.data;

  // Browser guest room ring: the buyer joined the public room and the host
  // app is not connected, so wake the phone with the native call UI.
  if (data['type'] == 'ROOM_INCOMING_CALL') {
    await _showRoomIncomingCall(data);
    return;
  }

  // 1. Wake up phone for Incoming Voice Call
  if (data['type'] == 'INCOMING_CALL') {
    final callerId = data['callerId'] as String? ?? '';
    try {
      if (callerId.isNotEmpty) {
        bool blocked = false;
        try {
          blocked = BlockService.isBlocked(callerId);
        } catch (blockErr) {
          debugPrint(
              '[PushNotificationsRepo] isBlocked check error: $blockErr');
          blocked = false;
        }
        if (blocked) {
          debugPrint(
              '[PushNotificationsRepo] Suppressing background call from blocked caller: $callerId');
          return;
        }
      }
    } catch (e) {
      debugPrint('[PushNotificationsRepo] Error checking block status: $e');
    }

    try {
      if (callerId.isNotEmpty &&
          data['isMuted'] == 'true' &&
          SharedPref.isInitialized) {
        await SharedPref.instance.setBool('contact_muted_$callerId', true);
      }
      final isMuted = data['isMuted'] == 'true' ||
          (callerId.isNotEmpty &&
              SharedPref.isInitialized &&
              (SharedPref.instance.getBool('contact_muted_$callerId') ??
                  false));

      if (isMuted) {
        debugPrint(
            '[PushNotificationsRepo] Completely suppressing CallKit popup for muted caller: $callerId');
        return;
      }

      final callId = data['callId'] ?? '';
      final callerName = data['callerName'] ?? 'Incoming Call';
      final callerPhone = data['callerNumber'] ?? data['callerPhone'] ?? '';
      final callerAvatar = data['callerAvatar'] as String?;
      await CallKitService().showIncomingCall(
        callId: callId,
        callerId: callerId,
        callerName: callerName,
        callerPhone: callerPhone,
        callerAvatar: callerAvatar,
      );
    } catch (e, st) {
      debugPrint(
          '[PushNotificationsRepo] CallKitService showIncomingCall error: $e\n$st');
    }
    return;
  }

  // 1b. Booking alerts are display-only; the OS notification is enough, and
  // the bookings screen refreshes from Firestore when it opens.
  if (data['type'] == 'RESCHEDULE_REQUEST' ||
      data['type'] == 'BOOKING_REQUEST' ||
      data['type'] == 'BOOKING_CANCELLED') {
    return;
  }

  // 2. Remote Delete for Everyone / Purge synchronization in background
  if (data['type'] == 'DELETE_MESSAGE' || data['type'] == 'PURGE_EXPIRED') {
    final msgId = data['messageId'] as String?;
    final msgIdsJson = data['messageIds'] as String?;
    try {
      await IsarDb.init();
      if (msgId != null && msgId.isNotEmpty) {
        await IsarDb.deleteMessage(msgId);
      }
      if (msgIdsJson != null && msgIdsJson.isNotEmpty) {
        try {
          final List<dynamic> ids = jsonDecode(msgIdsJson);
          for (final id in ids) {
            await IsarDb.deleteMessage(id.toString());
          }
        } catch (_) {}
      }
      await IsarDb.purgeDisappearingMessages();
    } catch (e) {
      debugPrint(
          '[PushNotificationsRepo] Background delete message sync error: $e');
    }
    return;
  }

  // 3. Chat message delivered status update & local Isar persistence
  if (data['messageId'] != null) {
    try {
      final authorId = data['authorId'] as String? ?? '';
      if (authorId.isNotEmpty) {
        bool blocked = false;
        try {
          blocked = BlockService.isBlocked(authorId);
        } catch (_) {}
        if (blocked) {
          debugPrint(
              '[PushNotificationsRepo] Dropping background message from blocked author: $authorId');
          return;
        }
      }
      await IsarDb.init();
      // Opportunistically purge any expired disappearing messages from local Isar in the background isolate
      await IsarDb.purgeDisappearingMessages();

      final msgId = data['messageId'] as String;
      final content =
          data['messageContent'] as String? ?? data['body'] as String? ?? '';
      String currentUid = '';
      if (SharedPref.isInitialized) {
        final rawUser = SharedPref.instance.getString('user');
        if (rawUser != null) {
          try {
            final u = jsonDecode(rawUser);
            currentUid = u['id'] ?? '';
          } catch (_) {}
        }
      }

      Timestamp? expiresAt;
      if (data['expiresAt'] != null) {
        try {
          final expMs = int.tryParse(data['expiresAt'].toString());
          if (expMs != null) {
            expiresAt = Timestamp.fromMillisecondsSinceEpoch(expMs);
          }
        } catch (_) {}
      }

      if (msgId.isNotEmpty && authorId.isNotEmpty) {
        await IsarDb.addMessage(Message(
          id: msgId,
          content: content,
          status: MessageStatus.delivered,
          senderId: authorId,
          receiverId: currentUid,
          timestamp: Timestamp.now(),
          expiresAt: expiresAt,
        ));
      }
    } catch (e) {
      debugPrint(
          '[PushNotificationsRepo] Background message Isar save error: $e');
    }

    try {
      await ProviderContainer()
          .read(firebaseFirestoreRepositoryProvider)
          .sendSystemMessage(
            message: SystemMessage(
              targetId: data['messageId'],
              action: MessageAction.statusUpdate,
              update: MessageStatus.delivered.value,
            ),
            receiverId: data['authorId'],
          );
    } catch (e) {
      debugPrint(
          '[PushNotificationsRepo] Background delivered status update error: $e');
    }
  }
}

void handleTokenRefresh(String newToken, Ref ref) {
  final oldToken = SharedPref.instance.getString('fcmToken');
  if (newToken == oldToken) return;

  SharedPref.instance.setString('fcmToken', newToken);
  ref.read(firebaseFirestoreRepositoryProvider).setFcmToken(newToken);
}
