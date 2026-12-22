import 'dart:convert';
import 'package:flutter/foundation.dart';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart' hide User;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart' as http;
import 'package:livocal/shared/constants/app_config.dart';
import 'package:livocal/features/chat/models/message.dart';
import 'package:livocal/shared/models/user.dart';
import 'package:livocal/shared/repositories/isar_db.dart';
import 'package:livocal/shared/services/app_check_service.dart';
import 'package:livocal/shared/utils/phone_normalizer.dart';
import 'package:livocal/shared/utils/shared_pref.dart';
import 'package:livocal/features/settings/services/block_service.dart';

final firebaseFirestoreRepositoryProvider = Provider(
  (ref) => FirebaseFirestoreRepo(
    // Offline persistence keeps the chat list and messages readable from the
    // local cache on cold start instead of waiting for the network.
    firestore: FirebaseFirestore.instance
      ..settings = const Settings(
        persistenceEnabled: true,
        cacheSizeBytes: 100 * 1024 * 1024,
      ),
    ref: ref,
  ),
);

class FirebaseFirestoreRepo {
  final FirebaseFirestore firestore;
  final Ref ref;

  const FirebaseFirestoreRepo({
    required this.firestore,
    required this.ref,
  });

  Future<void> setActivityStatus({
    required String userId,
    required String statusValue,
  }) async {
    try {
      // Last-seen privacy: when the user hides their presence, never publish
      // "Online" to the shared user document.
      final lastSeenPref = SharedPref.instance.getString('privacy_last_seen');
      final presenceHidden =
          lastSeenPref == 'Nobody' || lastSeenPref == 'My contacts';
      final effectiveStatus = presenceHidden ? 'Offline' : statusValue;

      await firestore
          .collection('users')
          .doc(userId)
          .update({'activityStatus': effectiveStatus});
    } catch (e) {
      debugPrint(
          '[FirebaseFirestoreRepo] setActivityStatus failed for $userId: $e');
    }
  }

  Stream<UserActivityStatus> userActivityStatusStream({required userId}) {
    return firestore.collection('users').doc(userId).snapshots().map((event) {
      final data = event.data();
      if (data == null || data['activityStatus'] == null) {
        return UserActivityStatus.online;
      }
      return UserActivityStatus.fromValue(data['activityStatus']);
    }).handleError((err) {
      debugPrint(
          '[FirebaseFirestoreRepo] userActivityStatusStream error for $userId: $err');
      return UserActivityStatus.online;
    });
  }

  Future<void> sendMessage(Message message) async {
    if (BlockService.isBlocked(message.receiverId)) {
      debugPrint(
          '[FirebaseFirestoreRepo] Cannot send message to blocked contact ${message.receiverId}');
      throw StateError('Cannot send message to a blocked contact');
    }
    try {
      await firestore
          .collection('chats')
          .doc(message.receiverId)
          .collection('messages')
          .doc(message.id)
          .set(message.toMap())
          .timeout(const Duration(seconds: 4));
    } catch (e) {
      debugPrint(
          '[FirebaseFirestoreRepo] sendMessage failed for ${message.id}: $e');
      rethrow;
    }
  }

  Future<void> sendSystemMessage({
    required SystemMessage message,
    required String receiverId,
  }) async {
    try {
      final authUid = FirebaseAuth.instance.currentUser?.uid;
      final payload = message.toMap();
      if (authUid != null && !payload.containsKey('senderId')) {
        payload['senderId'] = authUid;
      }
      await firestore
          .collection('chats')
          .doc(receiverId)
          .collection('messages')
          .add(payload)
          .timeout(const Duration(seconds: 4));
    } catch (e) {
      debugPrint(
          '[FirebaseFirestoreRepo] sendSystemMessage failed for ${message.targetId}: $e');
    }
  }

  Future<User?> getUserById(String id) async {
    final documentSnapshot = await firestore.collection('users').doc(id).get();

    return documentSnapshot.exists
        ? User.fromMap(documentSnapshot.data()!)
        : null;
  }

  Stream<List<Message>> getChatStream(String ownId) {
    return firestore
        .collection('chats')
        .doc(ownId)
        .collection('messages')
        .snapshots()
        .asyncMap(
      (querySnap) async {
        final messages = <Message>[];

        for (final docChange in querySnap.docChanges) {
          if (docChange.type == DocumentChangeType.removed) continue;

          final docData = docChange.doc.data();
          if (docData == null) continue;

          final isSystemMessage = docData['action'] != null;
          if (isSystemMessage) {
            var deviceId = SharedPref.instance.getString('client_device_id');
            if (deviceId == null || deviceId.isEmpty) {
              deviceId = 'dev_${DateTime.now().millisecondsSinceEpoch}';
              SharedPref.instance.setString('client_device_id', deviceId);
            }

            final rawProcessed = docData['processedBy'];
            final processedBy =
                rawProcessed is List ? List<dynamic>.from(rawProcessed) : <dynamic>[];
            if (!processedBy.contains(deviceId)) {
              try {
                final msg = SystemMessage.fromMap(docData);
                switch (msg.action) {
                  case MessageAction.statusUpdate:
                    if (MessageStatus.values
                            .any((e) => e.value == msg.update) &&
                        msg.targetId.isNotEmpty) {
                      IsarDb.updateMessage(
                        msg.targetId,
                        status: MessageStatus.tryFromValue(msg.update),
                      );
                    }
                    break;
                }
                docChange.doc.reference.update({
                  'processedBy': FieldValue.arrayUnion([deviceId]),
                }).catchError((e) {
                  debugPrint(
                      'FirebaseFirestoreRepo update processedBy error: $e');
                });
              } catch (e) {
                debugPrint(
                    '[FirebaseFirestoreRepo] Ignoring malformed system message: $e');
              }
            }
            continue;
          }

          // Check if message was deleted for everyone (reflect in local storage & UI)
          if (docData['deletedForEveryone'] == true ||
              docData['content'] == '🚫 This message was deleted') {
            final msgId = docData['id']?.toString() ?? docChange.doc.id;
            await IsarDb.deleteMessageForEveryone(msgId);
          }

          // Drop already-expired disappearing messages
          final expiresAtRaw = docData['expiresAt'];
          if (expiresAtRaw != null) {
            DateTime? expDate;
            if (expiresAtRaw is Timestamp) {
              expDate = expiresAtRaw.toDate();
            } else if (expiresAtRaw is Map) {
              final sec = expiresAtRaw['_seconds'] ?? expiresAtRaw['seconds'];
              if (sec is num) {
                expDate = DateTime.fromMillisecondsSinceEpoch(sec.toInt() * 1000);
              }
            }
            if (expDate != null && expDate.isBefore(DateTime.now())) {
              docChange.doc.reference.delete().catchError((_) {});
              continue;
            }
          }

          final senderId = docData['senderId'] as String? ?? '';
          if (senderId.isNotEmpty &&
              senderId != ownId &&
              BlockService.isBlocked(senderId)) {
            debugPrint(
                '[FirebaseFirestoreRepo] Dropping message stream item from blocked sender: $senderId');
            continue;
          }

          // Real messages are preserved so multi-device sync and message history never get lost.
          // Malformed docs are skipped instead of breaking the whole sync stream.
          try {
            final parsed = Message.fromMap(docData);
            if (parsed.id.isNotEmpty) messages.add(parsed);
          } catch (e) {
            debugPrint(
                '[FirebaseFirestoreRepo] Ignoring malformed message doc ${docChange.doc.id}: $e');
          }
        }

        return messages;
      },
    );
  }

  Future<User?> getUserByPhone(String phoneNumber) async {
    try {
      final clean = phoneNumber.replaceAll(RegExp(r'[\s\-\(\)]'), '');
      if (clean.isEmpty) return null;

      final candidates = PhoneNormalizer.matchKeys(clean);

      // 1. Check local cache first. Synthetic `phone_<number>` rows are not
      // real Livocal accounts; never let them shadow a backend match.
      for (final cand in candidates) {
        final localUser = await IsarDb.getUserByPhone(cand);
        if (localUser != null && !PhoneNormalizer.isSyntheticId(localUser.id)) {
          return localUser;
        }
      }

      // 2. Authoritative backend match via Admin SDK (prevents client listing/enumeration)
      try {
        final idToken = await FirebaseAuth.instance.currentUser?.getIdToken();
        if (idToken != null) {
          final response = await http
              .post(
                Uri.parse(AppConfig.matchContactsUrl),
                headers: await AppCheckService.withAppCheck({
                  'Content-Type': 'application/json',
                  'Authorization': 'Bearer $idToken',
                }),
                body: jsonEncode({
                  'phoneNumbers': candidates.toList(),
                }),
              )
              .timeout(const Duration(seconds: 4));

          if (response.statusCode == 200) {
            final data = jsonDecode(response.body);
            final matches = data['matches'] as List<dynamic>? ?? [];
            if (matches.isNotEmpty) {
              final m = matches.first as Map<String, dynamic>;
              final phoneMap = m['phone'] as Map<String, dynamic>?;
              final rawNumber = phoneMap?['rawNumber'] as String? ?? '';
              final code = phoneMap?['code'] as String? ?? '';
              final number = phoneMap?['number'] as String? ?? '';
              final resolvedUser = User(
                id: m['id'] ?? '',
                name: m['name'] ?? '',
                avatarUrl: m['avatarUrl'] ?? '',
                phone: Phone(
                  code: code,
                  number: number,
                  formattedNumber:
                      rawNumber.isNotEmpty ? rawNumber : '$code$number',
                ),
                activityStatus: UserActivityStatus.fromValue(
                    m['activityStatus'] ?? 'online'),
              );
              await IsarDb.saveUser(resolvedUser);
              return resolvedUser;
            }
          }
        }
      } catch (backendErr) {
        debugPrint(
            '[FirebaseFirestoreRepo] backend getUserByPhone error: $backendErr');
      }

      return null;
    } catch (e) {
      debugPrint('getUserByPhone error: $e');
      return null;
    }
  }

  Future<void> setFcmToken(String token) async {
    String? userId;
    try {
      final raw = SharedPref.instance.getString('user');
      if (raw == null) return;
      final user = jsonDecode(raw);
      userId = user['id'];
      // Security: Store push tokens ONLY in the private /fcmTokens/{userId}
      // collection. `tokens` supports multiple signed-in devices; `token` is
      // kept for older server builds that only read the latest value.
      await firestore.collection('fcmTokens').doc(userId).set({
        'token': token,
        'tokens': FieldValue.arrayUnion([token]),
        'updatedAt': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true)).timeout(const Duration(seconds: 4));
    } catch (e) {
      debugPrint(
          '[FirebaseFirestoreRepo] saveFcmToken error for ${userId ?? "unknown"}: $e');
    }
  }

  /// Removes this device's token on logout so a signed-out phone stops
  /// receiving calls and messages for the account.
  Future<void> removeFcmToken(String token) async {
    String? userId;
    try {
      final raw = SharedPref.instance.getString('user');
      if (raw == null) return;
      final user = jsonDecode(raw);
      userId = user['id'];
      await firestore.collection('fcmTokens').doc(userId).set({
        'token': '',
        'tokens': FieldValue.arrayRemove([token]),
        'updatedAt': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true)).timeout(const Duration(seconds: 4));
    } catch (e) {
      debugPrint(
          '[FirebaseFirestoreRepo] removeFcmToken error for ${userId ?? "unknown"}: $e');
    }
  }

  Future<String> getFcmToken(String userId) async {
    try {
      final docSnap = await firestore
          .collection('fcmTokens')
          .doc(userId)
          .get()
          .timeout(const Duration(seconds: 3));
      return docSnap.data()?['token'] ?? '';
    } catch (e) {
      debugPrint('[FirebaseFirestoreRepo] getFcmToken error for $userId: $e');
      return '';
    }
  }
}
