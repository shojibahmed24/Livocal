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
}
