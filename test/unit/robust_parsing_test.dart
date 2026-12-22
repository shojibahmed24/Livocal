import 'package:flutter_test/flutter_test.dart';
import 'package:livocal/features/chat/models/message.dart';
import 'package:livocal/shared/utils/user_error.dart';

void main() {
  group('malformed Firestore message parsing', () {
    test('Message.fromMap tolerates missing and wrong-typed fields', () {
      final message = Message.fromMap(<String, dynamic>{
        'id': 123,
        'content': null,
        'senderId': 7,
        'receiverId': <String, dynamic>{},
        'status': 'NOT_A_STATUS',
        'timestamp': 'not-a-date',
        'attachment': 'broken',
        'replyTo': 42,
        'expiresAt': {'seconds': 'bad'},
      });
      expect(message.id, '123');
      expect(message.content, '');
      expect(message.senderId, '7');
      expect(message.receiverId, '');
      expect(message.status, MessageStatus.sent);
      expect(message.attachment, isNull);
      expect(message.replyTo, isNull);
      expect(message.expiresAt, isNull);
    });

    test('Message.fromMap keeps valid message fields', () {
      final message = Message.fromMap(<String, dynamic>{
        'id': 'm1',
        'content': 'hello',
        'senderId': 'a',
        'receiverId': 'b',
        'status': 'SEEN',
        'timestamp': {'_seconds': 10, '_nanoseconds': 0},
        'expiresAt': {'seconds': 20, 'nanoseconds': 0},
      });
      expect(message.id, 'm1');
      expect(message.content, 'hello');
      expect(message.status, MessageStatus.seen);
      expect(message.timestamp.seconds, 10);
      expect(message.expiresAt?.seconds, 20);
    });

    test('SystemMessage.fromMap rejects malformed docs safely', () {
      expect(
        () => SystemMessage.fromMap(<String, dynamic>{
          'action': 'UNKNOWN',
          'targetId': 'm1',
        }),
        throwsFormatException,
      );
      expect(
        () => SystemMessage.fromMap(<String, dynamic>{
          'action': 'STATUS_UPDATE',
        }),
        throwsFormatException,
      );
      final ok = SystemMessage.fromMap(<String, dynamic>{
        'action': 'STATUS_UPDATE',
        'targetId': 'm1',
        'update': 'SEEN',
        'senderId': 'a',
      });
      expect(ok.targetId, 'm1');
      expect(ok.action, MessageAction.statusUpdate);
    });
  });

  group('friendlyError', () {
    test('never leaks raw backend error bodies', () {
      expect(
        friendlyError(
          'Exception: upstream /internal/stack trace secret-token',
          fallback: 'Safe fallback',
        ),
        'Safe fallback',
      );
      expect(
        friendlyError(Exception('TimeoutException after 10s')),
        contains('timed out'),
      );
      expect(
        friendlyError(Exception('permission-denied')),
        contains('permission'),
      );
      expect(
        friendlyError(Exception('HTTP 429 too many requests')),
        contains('Too many'),
      );
    });
  });
}
