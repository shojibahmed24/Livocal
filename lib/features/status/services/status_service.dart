import 'dart:convert';
import 'dart:io';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/foundation.dart';
import 'package:livocal/features/settings/services/block_service.dart';
import 'package:livocal/features/status/models/status_model.dart';
import 'package:livocal/features/status/services/status_audience.dart';
import 'package:livocal/features/status/services/status_media_service.dart';
import 'package:livocal/shared/repositories/isar_db.dart';
import 'package:livocal/shared/utils/shared_pref.dart';

class StatusService {
  static final FirebaseFirestore _firestore = FirebaseFirestore.instance;

  /// Pure audience resolver (fail closed when an explicit only/except list is empty).
  static List<String> resolveAudience({
    required List<String> registeredUids,
    required String privacySetting,
    required List<String> excluded,
    required List<String> only,
    required List<String> blockedIds,
  }) {
    return StatusAudience.resolve(
      registeredUids: registeredUids,
      privacySetting: privacySetting,
      excluded: excluded,
      only: only,
      blockedIds: blockedIds,
    );
  }

  static Future<List<String>> _computeAudience(String privacySetting) async {
    try {
      final contacts = await IsarDb.getContacts();
      final registeredUids = contacts
          .map((c) => c.userId)
          .where((uid) => uid != null && uid.isNotEmpty)
          .cast<String>()
          .toList();
      return resolveAudience(
        registeredUids: registeredUids,
        privacySetting: privacySetting,
        excluded:
            SharedPref.instance.getStringList('status_privacy_excluded') ?? [],
        only: SharedPref.instance.getStringList('status_privacy_only') ?? [],
        blockedIds: BlockService.getBlockedIds(),
      );
    } catch (e) {
      debugPrint('[StatusService] audience resolution failed closed: $e');
      return const [];
    }
  }

  static Future<void> postStatus(StatusModel status) async {
    try {
      final privacySetting =
          SharedPref.instance.getString('status_privacy') ?? 'contacts';
      List<String> allowedRecipients = List<String>.from(status.allowedUserIds);
      if (allowedRecipients.isEmpty) {
        allowedRecipients = await _computeAudience(privacySetting);
      }
      final blocked = BlockService.getBlockedIds().toSet();
      if (blocked.isNotEmpty) {
        allowedRecipients =
            allowedRecipients.where((uid) => !blocked.contains(uid)).toList();
      }

      final payload = status.toMap();
      payload['privacy'] = privacySetting;
      payload['allowedUserIds'] = allowedRecipients;

      // 2. Post to Firestore collection 'statuses'
      await _firestore.collection('statuses').doc(status.id).set(payload);

      // 3. Cache my status locally in SharedPref
      final myStatusMap = {
        'id': status.id,
        'userId': status.userId,
        'userName': status.userName,
        'userAvatar': status.userAvatar,
        'text': status.text,
        'mediaUrl': status.mediaUrl,
        'colorValue': status.colorValue,
        'timestamp': status.timestamp.toIso8601String(),
        'privacy': privacySetting,
        'allowedUserIds': allowedRecipients,
      };
      await SharedPref.instance
          .setString('my_last_status', jsonEncode(myStatusMap));
    } catch (e) {
      debugPrint('[StatusService] postStatus error: $e');
      final myStatusMap = {
        'id': status.id,
        'userId': status.userId,
        'userName': status.userName,
        'userAvatar': status.userAvatar,
        'text': status.text,
        'mediaUrl': status.mediaUrl,
        'colorValue': status.colorValue,
        'timestamp': status.timestamp.toIso8601String(),
      };
      await SharedPref.instance
          .setString('my_last_status', jsonEncode(myStatusMap));
    }
  }

  static Future<StatusModel?> uploadPhotoStatus({
    required String userId,
    required String userName,
    required String userAvatar,
    required File imageFile,
    String caption = '',
  }) async {
    try {
      final now = DateTime.now();
      final statusId = 'status_${userId}_${now.millisecondsSinceEpoch}';

      // 1. Determine allowedUserIds for storage metadata
      final privacySetting =
          SharedPref.instance.getString('status_privacy') ?? 'contacts';
      final allowedRecipients = await _computeAudience(privacySetting);

      // 2. Upload to the private Supabase status folder through the relay.
      // The proxy only serves it to the author and the status's allowed users.
      final downloadUrl = await StatusMediaService.upload(imageFile);

      // 3. Create StatusModel
      final status = StatusModel(
        id: statusId,
        userId: userId,
        userName: userName,
        userAvatar: userAvatar,
        text: caption,
        mediaUrl: downloadUrl,
        colorValue: 0xFF000000,
        timestamp: now,
        allowedUserIds: allowedRecipients,
      );

      // 4. Save to Firestore
      await postStatus(status);
      return status;
    } catch (e) {
      debugPrint('[StatusService] uploadPhotoStatus error: $e');
      rethrow;
    }
  }

  static StatusModel? getMyLocalStatus() {
    try {
      final raw = SharedPref.instance.getString('my_last_status');
      if (raw == null || raw.isEmpty) return null;
      final map = jsonDecode(raw) as Map<String, dynamic>;
      final status = StatusModel.fromMap(map, map['id'] ?? '');
      if (status.isExpired) return null;
      return status;
    } catch (e) {
      debugPrint('StatusService.getMyLocalStatus error: $e');
      return null;
    }
  }

  static Stream<StatusModel?> getMyStatusStream(String currentUserId) {
    final cutoff = Timestamp.fromDate(
      DateTime.now().subtract(const Duration(hours: 24)),
    );
    // Range filter keeps list queries compliant with the 24h read rule.
    return _firestore
        .collection('statuses')
        .where('userId', isEqualTo: currentUserId)
        .where('timestamp', isGreaterThan: cutoff)
        .orderBy('timestamp', descending: true)
        .snapshots()
        .map((snap) {
      final fresh = snap.docs
          .map((doc) => StatusModel.fromMap(doc.data(), doc.id))
          .where((status) =>
              !status.isExpired &&
              status.timestamp
                  .isAfter(DateTime.now().subtract(const Duration(hours: 24))))
          .toList()
        ..sort((a, b) => b.timestamp.compareTo(a.timestamp));

      if (fresh.isEmpty) return getMyLocalStatus();
      return fresh.first;
    }).handleError((err) {
      debugPrint('[StatusService] getMyStatusStream error: $err');
      return getMyLocalStatus();
    });
  }

  static Stream<List<StatusModel>> getRecentStatusesStream(
      String currentUserId) {
    final cutoff = Timestamp.fromDate(
      DateTime.now().subtract(const Duration(hours: 24)),
    );
    return _firestore
        .collection('statuses')
        .where('allowedUserIds', arrayContains: currentUserId)
        .where('timestamp', isGreaterThan: cutoff)
        .orderBy('timestamp', descending: true)
        .snapshots()
        .map((snap) {
      final list = <StatusModel>[];
      for (final doc in snap.docs) {
        final st = StatusModel.fromMap(doc.data(), doc.id);
        if (st.userId != currentUserId && !st.isExpired) {
          list.add(st);
        }
      }
      list.sort((a, b) => b.timestamp.compareTo(a.timestamp));
      return list;
    }).handleError((err) {
      debugPrint('[StatusService] getRecentStatusesStream error: $err');
      return <StatusModel>[];
    });
  }

  static Set<String> getViewedStatusIds() {
    try {
      final list = SharedPref.instance.getStringList('viewed_status_ids') ?? [];
      return list.toSet();
    } catch (e, st) {
      debugPrint('[StatusService] getViewedStatusIds error: $e\n$st');
      return <String>{};
    }
  }

  static Future<void> markStatusAsViewed(String statusId) async {
    if (statusId.isEmpty) return;
    try {
      final set = getViewedStatusIds()..add(statusId);
      await SharedPref.instance
          .setStringList('viewed_status_ids', set.toList());
    } catch (e) {
      debugPrint('[StatusService] markStatusAsViewed error: $e');
    }
  }
}
