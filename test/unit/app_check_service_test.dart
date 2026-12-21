import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:livocal/shared/services/app_check_service.dart';

void main() {
  tearDown(AppCheckService.resetForTests);

  test('disabled App Check skips token fetch without error', () async {
    AppCheckService.resetForTests();
    expect(AppCheckService.isEnabled, isFalse);
    expect(await AppCheckService.token(), isNull);
    final headers = await AppCheckService.withAppCheck({'X-Test': '1'});
    expect(headers, {'X-Test': '1'});
  });

  test('main enables App Check only after provider activation', () {
    final source = File('lib/main.dart').readAsStringSync();
    final activateIndex = source.indexOf(
      'await FirebaseAppCheck.instance.activate(',
    );
    final markIndex = source.indexOf('AppCheckService.markActivated();');
    expect(activateIndex, greaterThanOrEqualTo(0));
    expect(markIndex, greaterThan(activateIndex));
  });
}
