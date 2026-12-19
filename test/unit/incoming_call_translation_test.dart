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

  test('remote language change shows coming-soon only for unsupported pairs',
      () {
    final source = _read(
      'lib/features/calls/controllers/call_controller.dart',
    );
    final start = source.indexOf('void _handleRemoteCallUpdate(');
    expect(start, greaterThanOrEqualTo(0));
    final end = source.indexOf('Future<void> _notifyRemoteCallee(', start);
    expect(end, greaterThan(start));
    final body = source.substring(start, end);

    expect(
      RegExp(r'if\s*\(\s*!isSameLanguage\s*&&\s*!canTranslate\s*\)')
          .hasMatch(body),
      isTrue,
      reason: 'coming-soon copy must require an unsupported pair',
    );
    expect(
      RegExp(r'if\s*\(\s*!isSameLanguage\s*\)').hasMatch(body),
      isFalse,
      reason:
          'supported pairs with translation manually off must not show coming-soon copy',
    );
    expect(
      RegExp(
        r'if\s*\(\s*!isSameLanguage\s*&&\s*!canTranslate\s*\)\s*\{[\s\S]*?translationEnabled:\s*false',
      ).hasMatch(body),
      isTrue,
      reason: 'unsupported remote language fallback must clear AI state',
    );
    expect(body.contains('Translation is turned off'), isTrue);
  });

  test('unsupported direct-voice fallbacks clear translationEnabled for HUD',
      () {
    final source = _read(
      'lib/features/calls/controllers/call_controller.dart',
    );

    final startEngines =
        source.indexOf('Future<void> _startInCallAudioEngines(');
    final toggleMute = source.indexOf('void toggleMute(', startEngines);
    expect(startEngines, greaterThanOrEqualTo(0));
    expect(toggleMute, greaterThan(startEngines));
    final engines = source.substring(startEngines, toggleMute);
    final directStart = engines.indexOf('if (!shouldTranslate)');
    final directEnd =
        engines.indexOf('// 2. Start Full-Duplex Audio Pipeline', directStart);
    expect(directStart, greaterThanOrEqualTo(0));
    expect(directEnd, greaterThan(directStart));
    final directBranch = engines.substring(directStart, directEnd);
    expect(
      RegExp(
        r'translationEnabled:\s*isLanguageUnsupported\s*\?\s*false\s*:\s*state\.translationEnabled',
      ).hasMatch(directBranch),
      isTrue,
      reason:
          'unsupported direct fallback must clear AI HUD state without touching same-language/manual-off',
    );

    final startPair =
        source.indexOf('Future<void> _applyLanguagePairUpdate(');
    final next = source.indexOf('/// Initiates an outgoing call', startPair);
    expect(startPair, greaterThanOrEqualTo(0));
    expect(next, greaterThan(startPair));
    final pairBody = source.substring(startPair, next);
    expect(
      RegExp(
        r'if\s*\(\s*!canTranslate\s*\)\s*\{\s*state\s*=\s*state\.copyWith\(\s*translationEnabled:\s*false',
      ).hasMatch(pairBody),
      isTrue,
      reason: 'unsupported language-pair update must clear AI state',
    );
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
