import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

void main() {
  test('app-to-app incoming call setup is read-only', () {
    final source = File(
      'lib/features/calls/views/incoming_call_screen.dart',
    ).readAsStringSync();
    final start = source.indexOf('Future<void> _openSetupSheet');
    expect(start, greaterThan(0));
    final body = source.substring(start, start + 700);
    expect(
      body.contains('interactive: false'),
      isTrue,
      reason: 'incoming language must come from both profiles, not a picker',
    );
    expect(body.contains('!isBrowserRoom'), isFalse);
  });

  test('incoming setup records manual translation toggles against refresh',
      () {
    final source = File(
      'lib/features/calls/views/incoming_call_screen.dart',
    ).readAsStringSync();
    final callback = source.indexOf('onTranslationChanged:');
    expect(callback, greaterThanOrEqualTo(0));
    final callbackBody = source.substring(callback, callback + 600);
    expect(callbackBody.contains('_userToggledTranslation = true'), isTrue);
    expect(callbackBody.contains('resolveIncomingAnswerTranslation'), isTrue);
    expect(
      source.contains('!_userToggledTranslation'),
      isTrue,
      reason: 'async capability refresh must respect a manual toggle',
    );
  });

  test('incoming setup enables only supported translation toggles', () {
    final source = File(
      'lib/features/calls/views/incoming_call_screen.dart',
    ).readAsStringSync();
    final start = source.indexOf('Future<void> _openSetupSheet');
    expect(start, greaterThan(0));
    final body = source.substring(start, start + 700);
    expect(
      body.contains('translationInteractive: canTranslate,'),
      isTrue,
      reason: 'supported incoming pairs must reveal the manual toggle',
    );
    expect(
      body.contains('translationInteractive: canTranslatePair('),
      isFalse,
      reason: 'toggle interactivity must reuse the computed pair support',
    );
    expect(
      body.contains('if (!mounted || !canTranslate) return;'),
      isTrue,
      reason: 'unsupported incoming pairs must ignore toggle callbacks',
    );
  });
}
