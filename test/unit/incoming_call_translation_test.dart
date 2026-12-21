import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

String _read(String path) => File(path).readAsStringSync();

String _applyLanguagePairUpdateBody(String source) {
  final start = source.indexOf('Future<void> _applyLanguagePairUpdate(');
  final next = source.indexOf('/// Initiates an outgoing call', start);
  expect(start, greaterThanOrEqualTo(0));
  expect(next, greaterThan(start));
  return source.substring(start, next);
}

String? _branchBody(String body, RegExp header, RegExp nextHeader) {
  final match = header.firstMatch(body);
  if (match == null) return null;
  final rest = body.substring(match.end);
  final nextMatch = nextHeader.firstMatch(rest);
  if (nextMatch == null) return null;
  return rest.substring(0, nextMatch.start);
}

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
    final match =
        RegExp(r'(?:Future<void>|void)\s+_handleRemoteCallUpdate\(')
            .firstMatch(source);
    expect(match, isNotNull);
    final start = match!.start;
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

  test('remote language change refreshes capabilities before policy check',
      () async {
    final source = _read(
      'lib/features/calls/controllers/call_controller.dart',
    );
    final match =
        RegExp(r'(?:Future<void>|void)\s+_handleRemoteCallUpdate\(')
            .firstMatch(source);
    expect(match, isNotNull);
    final start = match!.start;
    final end = source.indexOf('Future<void> _notifyRemoteCallee(', start);
    expect(end, greaterThan(start));
    final body = source.substring(start, end);

    final refreshIndex =
        body.indexOf('TranslationCapabilities.instance.refresh()');
    final canTranslateIndex = body.indexOf('canTranslatePair(');
    expect(
      refreshIndex,
      greaterThanOrEqualTo(0),
      reason: 'remote language change must refresh live capabilities',
    );
    expect(
      canTranslateIndex,
      greaterThan(refreshIndex),
      reason: 'capability refresh must settle before translation policy runs',
    );
    expect(
      RegExp(r'unawaited\(\s*_handleRemoteCallUpdateSafely\(')
          .allMatches(source)
          .length,
      greaterThanOrEqualTo(2),
      reason: 'Firestore listener callbacks must not leak unhandled futures',
    );
    expect(
      source.contains('Future<void> _handleRemoteCallUpdateSafely('),
      isTrue,
      reason: 'remote update listener must route through an error-safe wrapper',
    );
  });

  test('stale controller language refresh cannot reconfigure call audio', () {
    final source = _read(
      'lib/features/calls/controllers/call_controller.dart',
    );
    expect(
      RegExp(r'int\s+_remoteLanguageUpdateGeneration\s*=\s*0\s*;')
          .hasMatch(source),
      isTrue,
      reason: 'controller must track a remote language update generation',
    );
    final match =
        RegExp(r'(?:Future<void>|void)\s+_handleRemoteCallUpdate\(')
            .firstMatch(source);
    expect(match, isNotNull);
    final start = match!.start;
    final end = source.indexOf('Future<void> _notifyRemoteCallee(', start);
    expect(end, greaterThan(start));
    final body = source.substring(start, end);

    final refreshIndex =
        body.indexOf('TranslationCapabilities.instance.refresh()');
    expect(
      refreshIndex,
      greaterThanOrEqualTo(0),
      reason: 'language-change branch must refresh capabilities',
    );
    final beforeRefresh = body.substring(0, refreshIndex);
    final afterRefresh = body.substring(refreshIndex);

    expect(
      beforeRefresh.contains('final callId = state.activeSession!.callId;'),
      isTrue,
      reason: 'call id snapshot must be captured before awaiting refresh',
    );
    expect(
      beforeRefresh.contains(
        'final generation = ++_remoteLanguageUpdateGeneration;',
      ),
      isTrue,
      reason: 'language generation must be captured before awaiting refresh',
    );
    expect(
      RegExp(
        r'if\s*\(\s*generation\s*!=\s*_remoteLanguageUpdateGeneration\s*\|\|[\s\S]*?current\s*==\s*null[\s\S]*?current\.callId\s*!=\s*callId[\s\S]*?current\.status\s*!=\s*CallStateStatus\.connected[\s\S]*?state\.peerLangCode\s*!=\s*remotePeerLang\s*\)\s*\{\s*return\s*;\s*\}',
      ).hasMatch(afterRefresh),
      isTrue,
      reason:
          'post-await guard must verify generation, call snapshot, connected status and peer language',
    );
    expect(
      afterRefresh.contains('callId: callId,'),
      isTrue,
      reason: 'translator connect must use the verified call id snapshot',
    );
    expect(
      afterRefresh.contains('callId: remote.callId'),
      isFalse,
      reason: 'post-refresh translator connect must not reuse remote call id',
    );

    final cleanupStart = source.indexOf('Future<void> _cleanupActiveResources()');
    expect(cleanupStart, greaterThanOrEqualTo(0));
    final cleanupBody = source.substring(cleanupStart);
    expect(
      cleanupBody.contains('_remoteLanguageUpdateGeneration++;'),
      isTrue,
      reason: 'call cleanup must invalidate in-flight language refreshes',
    );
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
  });

  test('mid-call pair update announces activation only when translation stays on',
      () {
    final source = _read(
      'lib/features/calls/controllers/call_controller.dart',
    );
    final pairBody = _applyLanguagePairUpdateBody(source);
    final sameLangIndex = pairBody.indexOf('final isSameLanguage');
    final canTranslateIndex = pairBody.indexOf('final canTranslate');
    final captionIndex = pairBody.indexOf('realtimeTranslationActive');
    expect(sameLangIndex, greaterThanOrEqualTo(0));
    expect(canTranslateIndex, greaterThan(sameLangIndex));
    expect(
      captionIndex,
      greaterThan(canTranslateIndex),
      reason:
          'pair support must be resolved before building the switch caption',
    );
    expect(
      'realtimeTranslationActive'.allMatches(pairBody).length,
      equals(1),
      reason: 'only the translation-stays-on branch may announce activation',
    );
    expect(
      'Switched live translation pair'.allMatches(pairBody).length,
      equals(1),
      reason: 'the switch caption must not be emitted on direct fallbacks',
    );

    final staysBranch = _branchBody(
      pairBody,
      RegExp(
        r'(?:if|else\s+if)\s*\(\s*state\.translationEnabled\s*&&\s*!isSameLanguage\s*&&\s*canTranslate\s*\)\s*\{',
      ),
      RegExp(r'else\s+if\s*\(\s*isSameLanguage\s*\)\s*\{'),
    );
    expect(
      staysBranch,
      isNotNull,
      reason: 'supported active-translation branch missing',
    );
    expect(staysBranch!.contains('realtimeTranslationActive'), isTrue);
    expect(staysBranch.contains('Switched live translation pair'), isTrue);
    expect(staysBranch.contains('_ensureTranslationAudio'), isTrue);
  });

  test('mid-call unsupported pair shows coming-soon notice and clears AI state',
      () {
    final source = _read(
      'lib/features/calls/controllers/call_controller.dart',
    );
    final pairBody = _applyLanguagePairUpdateBody(source);
    final unsupportedBranch = _branchBody(
      pairBody,
      RegExp(
        r'else\s+if\s*\(\s*!isSameLanguage\s*&&\s*!canTranslate\s*\)\s*\{',
      ),
      RegExp(r'else\s*\{'),
    );
    expect(unsupportedBranch, isNotNull);
    expect(
      unsupportedBranch!.contains('translationNotSupportedForLanguage'),
      isTrue,
      reason: 'local participant must get the coming-soon notice bubble',
    );
    expect(
      RegExp(
        r"AppStrings\.get\(\s*'translationNotSupportedForLanguage'\s*,\s*_currentAppLang\s*,?\s*\)",
      ).hasMatch(unsupportedBranch),
      isTrue,
    );
    expect(unsupportedBranch.contains('realtimeTranslationActive'), isFalse);
    expect(
      RegExp(
        r'activeSession\??\.copyWith\([\s\S]{0,64}translationEnabled:\s*false',
      ).hasMatch(unsupportedBranch),
      isTrue,
      reason:
          'unsupported direct fallback must clear activeSession.translationEnabled',
    );
    expect(
      RegExp(
        r'state\s*=\s*state\.copyWith\([\s\S]{0,160}translationEnabled:\s*false',
      ).hasMatch(unsupportedBranch),
      isTrue,
      reason: 'unsupported direct fallback must clear top-level AI state',
    );
  });

  test('mid-call same-language fallback clears AI state without coming-soon',
      () {
    final source = _read(
      'lib/features/calls/controllers/call_controller.dart',
    );
    final pairBody = _applyLanguagePairUpdateBody(source);
    final sameBranch = _branchBody(
      pairBody,
      RegExp(r'else\s+if\s*\(\s*isSameLanguage\s*\)\s*\{'),
      RegExp(
        r'else\s+if\s*\(\s*!isSameLanguage\s*&&\s*!canTranslate\s*\)\s*\{',
      ),
    );
    expect(sameBranch, isNotNull);
    expect(sameBranch!.contains('translationNotSupportedForLanguage'), isFalse);
    expect(sameBranch.contains('realtimeTranslationActive'), isFalse);
    expect(sameBranch.contains('CallAudioMode.originalOnly'), isTrue);
    expect(
      RegExp(
        r'activeSession\??\.copyWith\([\s\S]{0,64}translationEnabled:\s*false',
      ).hasMatch(sameBranch),
      isTrue,
      reason:
          'same-language direct fallback must clear activeSession.translationEnabled',
    );
    expect(
      RegExp(
        r'state\s*=\s*state\.copyWith\([\s\S]{0,120}translationEnabled:\s*false',
      ).hasMatch(sameBranch),
      isTrue,
      reason: 'same-language direct fallback must clear top-level AI state',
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
