import 'package:flutter_test/flutter_test.dart';
import 'package:livocal/shared/repositories/wallet_repository.dart';

void main() {
  test('parses a credited response', () {
    final result = PlayVerifyResult.fromJson({
      'success': true,
      'minutes': 180,
      'balance': 240,
    });
    expect(result.success, true);
    expect(result.minutes, 180);
  });

  test('parses an error response', () {
    final result = PlayVerifyResult.fromJson({
      'error': 'PLAY_BILLING_NOT_CONFIGURED',
    });
    expect(result.success, false);
    expect(result.message, contains('PLAY_BILLING_NOT_CONFIGURED'));
  });
}
