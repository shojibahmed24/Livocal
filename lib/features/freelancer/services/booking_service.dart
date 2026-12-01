import 'dart:async';
import 'dart:convert';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:isar/isar.dart';

import 'package:livocal/features/freelancer/models/booking.dart';
import 'package:livocal/features/freelancer/services/crm_service.dart';
import 'package:livocal/features/freelancer/services/reminder_service.dart';
import 'package:livocal/shared/constants/app_config.dart';
import 'package:livocal/shared/repositories/isar_db.dart';

/// Host-side booking list with confirm / reschedule / cancel.
class BookingService {
  BookingService._();

  static CollectionReference<Map<String, dynamic>> get _remote =>
      FirebaseFirestore.instance.collection('bookings');

  static Stream<List<Booking>> watch(String hostUid) {
    return IsarDb.isar.bookings
        .filter()
        .hostUidEqualTo(hostUid)
        .watch(fireImmediately: true)
        .map((rows) {
      final list = List<Booking>.from(rows)
        ..sort((a, b) => a.startAt.compareTo(b.startAt));
      return list;
    });
  }

  /// Pulls every booking of this host (server writes the documents).
  static Future<void> pull(String hostUid) async {
    try {
      final snapshot = await _remote
          .where('hostUid', isEqualTo: hostUid)
          .get(const GetOptions(source: Source.server))
          .timeout(const Duration(seconds: 10));

      for (final doc in snapshot.docs) {
        await _upsert(Booking.fromMap(doc.id, doc.data()));
      }
    } catch (e) {
      debugPrint('[BookingService] pull failed: $e');
    }
  }

  /// Realtime host inbox. Keeps Isar in sync while the screen is open so a
  /// buyer's reschedule request (or any host change) appears without leaving
  /// and re-entering the screen.
  static StreamSubscription<QuerySnapshot<Map<String, dynamic>>> watchRemote(
    String hostUid,
  ) {
    return _remote
        .where('hostUid', isEqualTo: hostUid)
        .snapshots()
        .listen((snapshot) {
      for (final change in snapshot.docChanges) {
        if (change.type == DocumentChangeType.removed) continue;
        unawaited(
          _upsert(
            Booking.fromMap(
              change.doc.id,
              change.doc.data() ?? const <String, dynamic>{},
            ),
          ),
        );
      }
    }, onError: (Object error) {
      debugPrint('[BookingService] remote watch failed: $error');
    });
  }

  static Future<void> _upsert(Booking booking) async {
    final existing = await IsarDb.isar.bookings
        .filter()
        .remoteIdEqualTo(booking.remoteId)
        .findFirst();
    if (existing != null &&
        existing.status == booking.status &&
        existing.startAt.millisecondsSinceEpoch ==
            booking.startAt.millisecondsSinceEpoch &&
        existing.rescheduleStatus == booking.rescheduleStatus &&
        existing.requestedStartAt?.millisecondsSinceEpoch ==
            booking.requestedStartAt?.millisecondsSinceEpoch &&
        existing.requestedEndAt?.millisecondsSinceEpoch ==
            booking.requestedEndAt?.millisecondsSinceEpoch &&
        existing.rescheduleNote == booking.rescheduleNote) {
      return;
    }
    await IsarDb.isar.writeTxn(() => IsarDb.isar.bookings.put(booking));
  }

  static Future<void> confirm(Booking booking,
      {required String hostUid}) async {
    booking.status = 'confirmed';
    await _saveLocal(booking);
    await _push(booking);
    await _afterConfirm(booking, hostUid);
  }

  /// Confirmed bookings become a CRM follow-up when the guest is a known user.
  static Future<void> _afterConfirm(Booking booking, String hostUid) async {
    try {
      final guestUid = await _resolveGuestUid(booking.guestContact);
      if (guestUid != null && guestUid.isNotEmpty && guestUid != hostUid) {
        final entry = await CrmService.ensure(hostUid, guestUid);
        entry.followUpAt = booking.startAt;
        if (entry.stage == CrmService.stageNew) {
          entry.stage = CrmService.stageNegotiating;
        }
        await CrmService.save(entry);
        await ReminderService.scheduleFollowUp(
          id: entry.id,
          clientName: booking.guestName,
          at: booking.startAt,
        );
      }
    } catch (e) {
      debugPrint('[BookingService] confirm side effects failed: $e');
    }
  }

  /// Returns false when the new time overlaps another active booking.
  static Future<bool> reschedule(Booking booking, DateTime startAt) async {
    final duration = booking.endAt.difference(booking.startAt);
    final newEnd = startAt.add(duration);
    if (await _hasConflict(booking, startAt, newEnd)) return false;

    booking.startAt = startAt;
    booking.endAt = newEnd;
    await _saveLocal(booking);
    await _push(booking, notifyStatus: 'rescheduled');
    return true;
  }

  static Future<void> cancel(Booking booking) async {
    booking.status = 'cancelled';
    await _saveLocal(booking);
    await _push(booking);
  }

  static Future<bool> _hasConflict(
    Booking booking,
    DateTime start,
    DateTime end,
  ) async {
    final rows = await IsarDb.isar.bookings
        .filter()
        .hostUidEqualTo(booking.hostUid)
        .findAll();
    return rows.any((other) {
      if (other.id == booking.id || other.isCancelled) return false;
      final otherStart =
          other.hasPendingReschedule ? other.requestedStartAt! : other.startAt;
      final otherEnd =
          other.hasPendingReschedule ? other.requestedEndAt! : other.endAt;
      return otherStart.isBefore(end) && otherEnd.isAfter(start);
    });
  }

  /// Applies the buyer's requested time and confirms the booking.
  ///
  /// The Firestore transaction only succeeds while the request is still
  /// pending and the booking is not cancelled, so a stale client cannot
  /// apply a withdrawn request or revive a cancelled booking.
  static Future<bool> approveReschedule(Booking booking) async {
    final start = booking.requestedStartAt;
    final end = booking.requestedEndAt;
    if (start == null || end == null) return false;
    if (await _hasConflict(booking, start, end)) return false;

    final ok = await _resolveReschedule(
      booking,
      approve: true,
      start: start,
      end: end,
    );
    if (!ok) return false;

    booking.startAt = start;
    booking.endAt = end;
    booking.status = 'confirmed';
    booking.rescheduleStatus = 'approved';
    booking.requestedStartAt = null;
    booking.requestedEndAt = null;
    booking.rescheduleNote = '';
    booking.synced = true;
    await IsarDb.isar.writeTxn(() => IsarDb.isar.bookings.put(booking));
    await _notifyBuyer(booking, 'rescheduled');
    await _afterConfirm(booking, booking.hostUid);
    return true;
  }

  /// Rejects the buyer's requested time; the original booking is untouched.
  static Future<bool> declineReschedule(Booking booking) async {
    final ok = await _resolveReschedule(booking, approve: false);
    if (!ok) return false;

    booking.rescheduleStatus = 'declined';
    booking.requestedStartAt = null;
    booking.requestedEndAt = null;
    booking.rescheduleNote = '';
    booking.synced = true;
    await IsarDb.isar.writeTxn(() => IsarDb.isar.bookings.put(booking));
    await _notifyBuyer(booking, 'reschedule_declined');
    return true;
  }

  static Future<bool> _resolveReschedule(
    Booking booking, {
    required bool approve,
    DateTime? start,
    DateTime? end,
  }) async {
    try {
      final doc = _remote.doc(booking.remoteId);
      await FirebaseFirestore.instance.runTransaction((tx) async {
        final snapshot = await tx.get(doc);
        final data = snapshot.data();
        if (data == null) throw StateError('not_found');
        if (data['status'] == 'cancelled') throw StateError('cancelled');
        if (data['rescheduleStatus'] != 'pending') throw StateError('stale');

        final now = DateTime.now().toUtc().toIso8601String();
        final update = <String, dynamic>{
          'rescheduleStatus': approve ? 'approved' : 'declined',
          'rescheduleResolvedAt': now,
          'rescheduleResolvedBy': 'host',
          'requestedStartAt': FieldValue.delete(),
          'requestedEndAt': FieldValue.delete(),
          'rescheduleNote': FieldValue.delete(),
          'updatedAt': now,
        };
        if (approve) {
          update['status'] = 'confirmed';
          update['startAt'] = start!.toUtc().toIso8601String();
          update['endAt'] = end!.toUtc().toIso8601String();
        }
        tx.update(doc, update);
      });
      return true;
    } catch (e) {
      debugPrint('[BookingService] resolve reschedule failed: $e');
      return false;
    }
  }

  static Future<void> _saveLocal(Booking booking) async {
    booking.synced = false;
    await IsarDb.isar.writeTxn(() => IsarDb.isar.bookings.put(booking));
  }

  static Future<void> _push(Booking booking, {String? notifyStatus}) async {
    try {
      await _remote.doc(booking.remoteId).update({
        'status': booking.status,
        'startAt': booking.startAt.toUtc().toIso8601String(),
        'endAt': booking.endAt.toUtc().toIso8601String(),
      });
      booking.synced = true;
      await IsarDb.isar.writeTxn(() => IsarDb.isar.bookings.put(booking));
      final status = notifyStatus ??
          ((booking.status == 'confirmed' || booking.status == 'cancelled')
              ? booking.status
              : null);
      if (status != null) {
        _notifyBuyer(booking, status);
      }
    } catch (e) {
      debugPrint('[BookingService] push failed: $e');
    }
  }

  /// Fire-and-forget: tells the relay so the buyer's web dashboard gets an
  /// in-app notification. A failed notification must never block the booking.
  static Future<void> _notifyBuyer(Booking booking, String status) async {
    try {
      final token = await FirebaseAuth.instance.currentUser?.getIdToken();
      if (token == null || token.isEmpty) return;
      await http
          .post(
            Uri.parse(AppConfig.buyerBookingStatusUrl),
            headers: {
              'Content-Type': 'application/json',
              'Authorization': 'Bearer $token',
            },
            body: jsonEncode({
              'bookingId': booking.remoteId,
              'status': status,
            }),
          )
          .timeout(const Duration(seconds: 8));
    } catch (e) {
      debugPrint('[BookingService] buyer notification failed: $e');
    }
  }

  /// Matches a guest contact string against locally known users by digits.
  static Future<String?> _resolveGuestUid(String contact) async {
    final digits = contact.replaceAll(RegExp(r'[^0-9]'), '');
    if (digits.length < 7) return null;
    try {
      final users = await IsarDb.getUsers();
      final tail =
          digits.length > 10 ? digits.substring(digits.length - 10) : digits;
      for (final user in users) {
        final userDigits =
            user.phone.rawNumber.replaceAll(RegExp(r'[^0-9]'), '');
        if (userDigits.length >= 7 && userDigits.endsWith(tail)) {
          return user.id;
        }
      }
    } catch (e) {
      debugPrint('[BookingService] guest match failed: $e');
    }
    return null;
  }
}
