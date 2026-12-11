import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

void main() {
  test('certificate pin set has at least 60 days before expiry', () {
    final xml = File(
      'android/app/src/main/res/xml/network_security_config.xml',
    ).readAsStringSync();
    final match = RegExp(r'expiration="(\d{4}-\d{2}-\d{2})"').firstMatch(xml);
    expect(match, isNotNull, reason: 'pin-set expiration is required');
    final expiry = DateTime.parse(match!.group(1)!);
    final days = expiry.difference(DateTime.now()).inDays;
    expect(
      days,
      greaterThanOrEqualTo(60),
      reason: 'renew the certificate pins before $expiry (only $days days left)',
    );
  });
}
