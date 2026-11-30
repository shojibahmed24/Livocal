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
