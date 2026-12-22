import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:flutter_timezone/flutter_timezone.dart';
import 'package:isar/isar.dart';
import 'package:timezone/data/latest_all.dart' as tz_data;
import 'package:timezone/timezone.dart' as tz;

import 'package:livocal/features/freelancer/models/crm_entry.dart';
import 'package:livocal/features/freelancer/models/invoice.dart';
import 'package:livocal/features/freelancer/services/reminder_planner.dart';
import 'package:livocal/shared/repositories/isar_db.dart';
import 'package:livocal/shared/utils/app_localizations.dart';
import 'package:livocal/shared/utils/shared_pref.dart';

/// Device-local freelancer reminders: CRM follow-ups, invoice stages and a
/// daily digest. No client data leaves the device for this feature.
class ReminderService {
  ReminderService._();

  static final FlutterLocalNotificationsPlugin _plugin =
      FlutterLocalNotificationsPlugin();
  static bool _ready = false;

  /// Set by main to open invoice/CRM/digest screens from a notification tap.
  static Future<void> Function(String payload)? onOpenPayload;

  static const _channelId = 'livocal_reminders';
  static const _channelName = 'Reminders';

  static const prefFollowUp = 'reminders_followup_enabled';
  static const prefInvoice = 'reminders_invoice_enabled';
  static const prefDigest = 'reminders_digest_enabled';

  /// Notification copy follows the app language saved in preferences.
  static String _tr(String key, [Map<String, String> args = const {}]) {
    final lang = SharedPref.instance.getString('app_language') ?? 'en';
    return AppStrings.get(key, lang, args: args);
  }

  static bool _enabled(String key) {
    try {
      return SharedPref.instance.getBool(key) ?? true;
    } catch (_) {
      return true;
    }
  }

  static Future<void> _ensureReady() async {
    if (_ready) return;
    tz_data.initializeTimeZones();
    try {
      final info = await FlutterTimezone.getLocalTimezone();
      tz.setLocalLocation(tz.getLocation(info.identifier));
    } catch (e) {
      debugPrint('[ReminderService] timezone lookup failed: $e');
    }
    try {
      await _plugin.initialize(
        settings: const InitializationSettings(
          android: AndroidInitializationSettings('@mipmap/ic_launcher'),
          iOS: DarwinInitializationSettings(),
        ),
        onDidReceiveNotificationResponse: _handleResponse,
      );
      _ready = true;
    } catch (e) {
      debugPrint('[ReminderService] init failed: $e');
    }
  }

  static void _handleResponse(NotificationResponse response) {
    final payload = response.payload;
    if (payload == null || payload.isEmpty) return;
    final open = onOpenPayload;
    if (open != null) unawaited(open(payload));
  }

  /// Call after the first frame when the app was launched by a notification.
  static Future<void> consumeLaunchPayload() async {
    await _ensureReady();
    if (!_ready) return;
    try {
      final details = await _plugin.getNotificationAppLaunchDetails();
      if (details?.didNotificationLaunchApp != true) return;
      final payload = details?.notificationResponse?.payload;
      if (payload != null && payload.isNotEmpty) {
        final open = onOpenPayload;
        if (open != null) await open(payload);
      }
    } catch (e) {
      debugPrint('[ReminderService] launch payload failed: $e');
    }
  }

  static Future<void> _scheduleNotification({
    required int id,
    required String title,
    required String body,
    required DateTime at,
    String? payload,
  }) async {
    await _ensureReady();
    if (!_ready) return;
    try {
      await _plugin.cancel(id: id);
      if (!at.isAfter(DateTime.now())) return;

      final android = _plugin.resolvePlatformSpecificImplementation<
          AndroidFlutterLocalNotificationsPlugin>();
      try {
        await android?.requestNotificationsPermission();
      } catch (_) {}

      await _plugin.zonedSchedule(
        id: id,
        title: title,
        body: body,
        scheduledDate: tz.TZDateTime.from(at, tz.local),
        notificationDetails: const NotificationDetails(
          android: AndroidNotificationDetails(
            _channelId,
            _channelName,
            channelDescription: 'Freelancer reminders and digest',
            importance: Importance.high,
            priority: Priority.high,
          ),
          iOS: DarwinNotificationDetails(),
        ),
        androidScheduleMode: AndroidScheduleMode.inexactAllowWhileIdle,
        payload: payload,
      );
    } catch (e) {
      debugPrint('[ReminderService] schedule failed for $id: $e');
    }
  }

  /// Schedules (or replaces) the reminder for one CRM entry.
  static Future<void> scheduleFollowUp({
    required int id,
    required String clientName,
    required DateTime at,
    bool refreshDigest = true,
  }) async {
    await _ensureReady();
    if (!_ready) return;
    if (!_enabled(prefFollowUp)) {
      await _plugin.cancel(id: id);
      return;
    }
    await _scheduleNotification(
      id: id,
      title: _tr('followUpReminderTitle', {'name': clientName}),
      body: _tr('followUpReminderBody', {'name': clientName}),
      at: at,
      payload: 'followup:$id',
    );
    if (refreshDigest) unawaited(refreshDailyDigest());
  }

  /// Schedules all five invoice stages and replaces any previous ones.
  static Future<void> scheduleInvoiceReminders({
    required int invoiceId,
    required String number,
    required String clientName,
    required DateTime dueDate,
    DateTime? now,
    bool refreshDigest = true,
  }) async {
    await _ensureReady();
    if (!_ready) return;
    await _cancelInvoiceIds(invoiceId);
    if (!_enabled(prefInvoice)) {
      if (refreshDigest) unawaited(refreshDailyDigest());
      return;
    }
    final reminders = ReminderPlanner.invoiceReminders(
      invoiceId: invoiceId,
      dueDate: dueDate,
      now: now,
    );
    for (final reminder in reminders) {
      final bodyKey = switch (reminder.stage) {
        InvoiceReminderStage.beforeDue => 'invoiceReminderBefore',
        InvoiceReminderStage.dueDate => 'invoiceReminderDue',
        InvoiceReminderStage.overdue3 ||
        InvoiceReminderStage.overdue7 ||
        InvoiceReminderStage.overdue14 =>
          'invoiceReminderOverdue',
      };
      final days = ReminderPlanner.overdueDays(dueDate, reminder.at);
      await _scheduleNotification(
        id: reminder.id,
        title: _tr('invoiceReminderTitle', {'number': number}),
        body: _tr(bodyKey, {
          'name': clientName,
          if (bodyKey == 'invoiceReminderOverdue') 'days': '$days',
        }),
        at: reminder.at,
        payload: 'invoice:$invoiceId',
      );
    }
    if (refreshDigest) unawaited(refreshDailyDigest());
  }

  static Future<void> _cancelInvoiceIds(int invoiceId) async {
    await _ensureReady();
    if (!_ready) return;
    for (final stage in InvoiceReminderStage.values) {
      await _plugin.cancel(
        id: ReminderPlanner.invoiceReminderId(invoiceId, stage.index),
      );
    }
    // Phase 2 builds used one due-date reminder with this id.
    await _plugin.cancel(
      id: ReminderPlanner.legacyInvoiceReminderId(invoiceId),
    );
  }

  static Future<void> cancelInvoiceReminders(int invoiceId) async {
    await _cancelInvoiceIds(invoiceId);
    unawaited(refreshDailyDigest());
  }

  static Future<void> cancelReminder(int id) async {
    await _ensureReady();
    if (!_ready) return;
    try {
      await _plugin.cancel(id: id);
    } catch (e) {
      debugPrint('[ReminderService] cancel failed: $e');
    }
  }

  /// Cancels every scheduled reminder (used on logout/account switch).
  static Future<void> cancelAll() async {
    await _ensureReady();
    if (!_ready) return;
    try {
      await _plugin.cancelAll();
    } catch (e) {
      debugPrint('[ReminderService] cancelAll failed: $e');
    }
  }

  /// One morning summary. Repeats daily only while tasks remain; every CRM or
  /// invoice write refreshes the counts and replaces the notification.
  static Future<void> refreshDailyDigest({DateTime? now}) async {
    await _ensureReady();
    if (!_ready) return;
    if (!_enabled(prefDigest)) {
      await _plugin.cancel(id: ReminderPlanner.dailyDigestId);
      return;
    }
    try {
      final current = now ?? DateTime.now();
      final today = DateTime(current.year, current.month, current.day);
      final tomorrow = today.add(const Duration(days: 1));
      final crm = await IsarDb.isar.crmEntrys.where().findAll();
      final invoices = await IsarDb.isar.invoices.where().findAll();

      final followUps = crm
          .where(
            (e) => e.followUpAt != null && e.followUpAt!.isBefore(tomorrow),
          )
          .length;
      final due = invoices
          .where(
            (i) =>
                i.status == 'sent' &&
                i.dueDate != null &&
                !i.dueDate!.isBefore(today) &&
                i.dueDate!.isBefore(tomorrow),
          )
          .length;
      final overdue = invoices
          .where(
            (i) =>
                i.status == 'sent' &&
                i.dueDate != null &&
                i.dueDate!.isBefore(today),
          )
          .length;

      if (followUps + due + overdue == 0) {
        await _plugin.cancel(id: ReminderPlanner.dailyDigestId);
        return;
      }
      final at = ReminderPlanner.nextDigestAt(current);
      await _plugin.cancel(id: ReminderPlanner.dailyDigestId);
      await _plugin.zonedSchedule(
        id: ReminderPlanner.dailyDigestId,
        title: _tr('dailyDigestTitle'),
        body: _tr('dailyDigestBody', {
          'followUps': '$followUps',
          'due': '$due',
          'overdue': '$overdue',
        }),
        scheduledDate: tz.TZDateTime.from(at, tz.local),
        notificationDetails: const NotificationDetails(
          android: AndroidNotificationDetails(
            _channelId,
            _channelName,
            channelDescription: 'Freelancer reminders and digest',
            importance: Importance.high,
            priority: Priority.high,
          ),
          iOS: DarwinNotificationDetails(),
        ),
        androidScheduleMode: AndroidScheduleMode.inexactAllowWhileIdle,
        matchDateTimeComponents: DateTimeComponents.time,
        payload: 'digest',
      );
    } catch (e) {
      debugPrint('[ReminderService] digest refresh failed: $e');
    }
  }

  /// Re-applies settings after a toggle: cancels disabled categories and
  /// schedules future enabled reminders from local data.
  static Future<void> applySettings() async {
    await _ensureReady();
    if (!_ready) return;
    try {
      final crm = await IsarDb.isar.crmEntrys.where().findAll();
      if (_enabled(prefFollowUp)) {
        for (final entry in crm) {
          if (entry.followUpAt != null) {
            final peer = await IsarDb.getUserById(entry.peerUid);
            await scheduleFollowUp(
              id: entry.id,
              clientName: peer?.name ?? entry.peerUid,
              at: entry.followUpAt!,
              refreshDigest: false,
            );
          }
        }
      } else {
        for (final entry in crm) {
          await _plugin.cancel(id: entry.id);
        }
      }

      final invoices = await IsarDb.isar.invoices.where().findAll();
      if (_enabled(prefInvoice)) {
        for (final invoice in invoices) {
          if (invoice.status == 'sent' && invoice.dueDate != null) {
            await scheduleInvoiceReminders(
              invoiceId: invoice.id,
              number: invoice.number,
              clientName: invoice.clientName,
              dueDate: invoice.dueDate!,
              refreshDigest: false,
            );
          }
        }
      } else {
        for (final invoice in invoices) {
          await _cancelInvoiceIds(invoice.id);
        }
      }
      await refreshDailyDigest();
    } catch (e) {
      debugPrint('[ReminderService] applySettings failed: $e');
    }
  }
}
