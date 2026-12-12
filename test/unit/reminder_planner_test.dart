import 'package:flutter_test/flutter_test.dart';
import 'package:livocal/features/freelancer/services/reminder_planner.dart';

void main() {
  group('Invoice reminder planning', () {
    test('schedules five stages from three days before to fourteen overdue', () {
      final reminders = ReminderPlanner.invoiceReminders(
        invoiceId: 7,
        dueDate: DateTime(2026, 12, 20),
        now: DateTime(2026, 12, 10, 12),
      );
      expect(reminders.length, 5);
      expect(reminders.map((r) => r.stage).toList(), [
        InvoiceReminderStage.beforeDue,
        InvoiceReminderStage.dueDate,
        InvoiceReminderStage.overdue3,
        InvoiceReminderStage.overdue7,
        InvoiceReminderStage.overdue14,
      ]);
      expect(reminders[0].at, DateTime(2026, 12, 17, 9));
      expect(reminders[1].at, DateTime(2026, 12, 20, 9));
      expect(reminders[2].at, DateTime(2026, 12, 23, 9));
      expect(reminders[3].at, DateTime(2026, 12, 27, 9));
      expect(reminders[4].at, DateTime(2027, 1, 3, 9));
      expect(reminders.map((r) => r.id).toSet().length, 5);
    });

    test('skips stages already in the past', () {
      final due = DateTime(2026, 12, 20);
      final four = ReminderPlanner.invoiceReminders(
        invoiceId: 7,
        dueDate: due,
        now: DateTime(2026, 12, 19, 12),
      );
      expect(four.length, 4);
      expect(four.first.stage, InvoiceReminderStage.dueDate);

      final three = ReminderPlanner.invoiceReminders(
        invoiceId: 7,
        dueDate: due,
        now: DateTime(2026, 12, 21, 12),
      );
      expect(three.length, 3);
      expect(three.first.stage, InvoiceReminderStage.overdue3);
    });

    test('stage ids are stable and do not collide across invoices', () {
      final a = ReminderPlanner.invoiceReminderId(7, 0);
      final b = ReminderPlanner.invoiceReminderId(7, 1);
      final c = ReminderPlanner.invoiceReminderId(8, 0);
      expect(a, isNot(b));
      expect(a, isNot(c));
      expect(a, ReminderPlanner.invoiceReminderId(7, 0));
    });
  });

  group('Daily digest planning', () {
    test('next digest is today at 09:00 before the cutoff, tomorrow after', () {
      expect(
        ReminderPlanner.nextDigestAt(DateTime(2026, 12, 10, 8)),
        DateTime(2026, 12, 10, 9),
      );
      expect(
        ReminderPlanner.nextDigestAt(DateTime(2026, 12, 10, 10)),
        DateTime(2026, 12, 11, 9),
      );
    });
  });
}
