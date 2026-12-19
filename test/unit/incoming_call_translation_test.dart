import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

String _read(String path) => File(path).readAsStringSync();

void main() {
  test('receiveIncomingCall honors the caller translationEnabled flag', () {
    final source = _read(
      'lib/features/calls/controllers/call_controller.dart',
    );
    final start = source.indexOf('CallSession receiveIncomingCall(');
    expect(start, greaterThanOrEqualTo(0));
    final signatureEnd = source.indexOf('}) {', start);
    expect(signatureEnd, greaterThan(start));
    final bodyStart = source.indexOf('{', signatureEnd);
    final nextMember = source.indexOf('bool _isTerminalCallStatus', bodyStart);
    expect(bodyStart, greaterThan(0));
    expect(nextMember, greaterThan(bodyStart));

    final signature = source.substring(start, signatureEnd);
    final body = source.substring(bodyStart, nextMember);
    expect(signature.contains('bool translationEnabled'), isTrue);

    final sessionStart = body.indexOf('CallSession(');
    expect(sessionStart, greaterThanOrEqualTo(0));
    final sessionEnd = body.indexOf(');', sessionStart);
    final literal = body.substring(sessionStart, sessionEnd);
    expect(
      literal.contains('translationEnabled: true'),
      isFalse,
      reason: 'incoming session must not hardcode translationEnabled: true',
    );
    expect(literal.contains('translationEnabled:'), isTrue);
  });

  test('base.dart passes the incoming session translationEnabled through', () {
    final base = _read('lib/features/home/views/base.dart');
    expect(
      base.contains('translationEnabled: incomingSession.translationEnabled'),
      isTrue,
    );
  });

  test('incoming call screen initializes translation from session and policy',
      () {
    final screen = _read('lib/features/calls/views/incoming_call_screen.dart');
    expect(screen.contains('activeSession?.translationEnabled'), isTrue);
    expect(screen.contains('canTranslatePair'), isTrue);
  });

  test('live translator is relay-only and handles unavailable translation', () {
    final translator = _read(
      'lib/features/calls/services/gemini_live_translator.dart',
    );
    expect(translator.contains('force' 'Direct'), isFalse);
    expect(translator.contains(['MISSING', 'API', 'KEY'].join('_')), isFalse);
    expect(
      RegExp(
        r"errCode\s*==\s*'LANG_UNSUPPORTED'\s*\|\|\s*errCode\s*==\s*'TRANSLATION_UNAVAILABLE'",
      ).hasMatch(translator),
      isTrue,
      reason:
          'LANG_UNSUPPORTED and TRANSLATION_UNAVAILABLE must mark translation unsupported',
    );
    expect(translator.contains('TRANSLATION_UNAVAILABLE'), isTrue);
  });
}
