import 'package:flutter/foundation.dart';

/// Pure scheduling decisions for local freelancer reminders.
///
/// Keeping this separate makes date maths testable without notifications,
/// Isar, or a device.
enum InvoiceReminderStage {
  beforeDue,
  dueDate,
  overdue3,
  overdue7,
  overdue14,
}

@immutable
class InvoiceReminder {
  const InvoiceReminder({
    required this.stage,
    required this.at,
    required this.id,
  });

  final InvoiceReminderStage stage;
  final DateTime at;
  final int id;
}

class ReminderPlanner {
  ReminderPlanner._();

  static const int invoiceIdBase = 1000000;
  static const int invoiceIdStride = 10;
  static const int dailyDigestId = 2000000001;
  static const int legacyInvoiceOffset = 900000;

  /// Stable per-invoice/per-stage notification id. Invoice ids are small Isar
  /// auto-increments; the modulo keeps us inside Android's 32-bit id range.
  static int invoiceReminderId(int invoiceId, int stageIndex) {
    final safe = invoiceId.abs() % 100000;
    return invoiceIdBase + safe * invoiceIdStride + stageIndex;
  }

  static int legacyInvoiceReminderId(int invoiceId) =>
      legacyInvoiceOffset + (invoiceId.abs() % 100000);

  /// -3 days, due date, +3, +7, +14 days. Past stages are skipped so a late
  /// app open does not fire a burst of stale reminders.
  static List<InvoiceReminder> invoiceReminders({
    required int invoiceId,
    required DateTime dueDate,
    DateTime? now,
  }) {
    final current = now ?? DateTime.now();
    final base = DateTime(dueDate.year, dueDate.month, dueDate.day, 9);
    const offsets = <InvoiceReminderStage, int>{
      InvoiceReminderStage.beforeDue: -3,
      InvoiceReminderStage.dueDate: 0,
      InvoiceReminderStage.overdue3: 3,
      InvoiceReminderStage.overdue7: 7,
      InvoiceReminderStage.overdue14: 14,
    };
    final result = <InvoiceReminder>[];
    for (final entry in offsets.entries) {
      final at = base.add(Duration(days: entry.value));
      if (at.isBefore(current)) continue;
      result.add(
        InvoiceReminder(
          stage: entry.key,
          at: at,
          id: invoiceReminderId(invoiceId, entry.key.index),
        ),
      );
    }
    return result;
  }

  static DateTime nextDigestAt(DateTime now) {
    final today = DateTime(now.year, now.month, now.day, 9);
    return today.isAfter(now) ? today : today.add(const Duration(days: 1));
  }

  static int overdueDays(DateTime dueDate, DateTime now) {
    final due = DateTime(dueDate.year, dueDate.month, dueDate.day);
    final today = DateTime(now.year, now.month, now.day);
    return today.difference(due).inDays;
  }
}
