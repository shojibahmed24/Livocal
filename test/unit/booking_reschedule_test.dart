import 'package:flutter_test/flutter_test.dart';
import 'package:livocal/features/freelancer/models/booking.dart';

void main() {
  test('parses a pending reschedule request', () {
    final booking = Booking.fromMap('b1', {
      'hostUid': 'h1',
      'guestName': 'Guest',
      'startAt': '2026-12-02T04:00:00.000Z',
      'endAt': '2026-12-02T05:00:00.000Z',
      'createdAt': '2026-12-01T00:00:00.000Z',
      'rescheduleStatus': 'pending',
      'requestedStartAt': '2026-12-03T04:00:00.000Z',
      'requestedEndAt': '2026-12-03T05:00:00.000Z',
      'rescheduleNote': 'Morning please',
    });
    expect(booking.hasPendingReschedule, true);
    expect(booking.requestedStartAt, isNotNull);
    expect(booking.rescheduleNote, 'Morning please');
  });

  test('toMap writes UTC timestamps', () {
    final booking = Booking(
      remoteId: 'b3',
      hostUid: 'h1',
      guestName: 'Guest',
      startAt: DateTime(2026, 12, 5, 10),
      endAt: DateTime(2026, 12, 5, 11),
      createdAt: DateTime(2026, 12, 1),
      rescheduleStatus: 'pending',
      requestedStartAt: DateTime(2026, 12, 6, 10),
      requestedEndAt: DateTime(2026, 12, 6, 11),
    );
    final map = booking.toMap();
    expect((map['startAt'] as String).endsWith('Z'), true);
    expect((map['endAt'] as String).endsWith('Z'), true);
    expect((map['requestedStartAt'] as String).endsWith('Z'), true);
  });

  test('legacy bookings have no pending request', () {
    final booking = Booking.fromMap('b2', {
      'hostUid': 'h1',
      'guestName': 'Guest',
      'startAt': '2026-12-02T04:00:00.000Z',
      'endAt': '2026-12-02T05:00:00.000Z',
      'createdAt': '2026-12-01T00:00:00.000Z',
    });
    expect(booking.hasPendingReschedule, false);
    expect(booking.requestedStartAt, isNull);
  });
}
