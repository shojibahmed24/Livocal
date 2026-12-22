import 'package:flutter_callkit_incoming/entities/entities.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:livocal/features/calls/services/call_kit_service.dart';

void main() {
  test('CallKit 3.x events map to their call ids', () {
    const params = CallKitParams(id: 'room_abc');
    expect(
      CallKitService.eventCallId(
        const CallEventActionCallAccept(params),
      ),
      'room_abc',
    );
    expect(
      CallKitService.eventCallId(
        const CallEventActionCallStart(params),
      ),
      'room_abc',
    );
    expect(
      CallKitService.eventCallId(
        const CallEventActionCallDecline(params),
      ),
      'room_abc',
    );
    expect(
      CallKitService.eventCallId(
        const CallEventActionCallTimeout('room_timeout'),
      ),
      'room_timeout',
    );
    expect(
      CallKitService.eventCallId(
        const CallEventActionCallEnded(params),
      ),
      'room_abc',
    );
    expect(
      CallKitService.eventCallId(
        const CallEventActionCallCallback('room_callback'),
      ),
      'room_callback',
    );
    expect(CallKitService.eventCallId(null), isNull);
  });
}
