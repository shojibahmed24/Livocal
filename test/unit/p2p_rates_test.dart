import 'package:flutter_test/flutter_test.dart';
import 'package:livocal/shared/repositories/wallet_repository.dart';
import 'dart:io';

void main() {
  test('P2P rates parse valid server values', () {
    final rates = P2pRates.fromJson({'usdToBdt': 118.5, 'minutesPerUsd': 7.2});
    expect(rates.usdToBdt, 118.5);
    expect(rates.minutesPerUsd, 7.2);
  });

  test('P2P rates fall back on missing or non-positive values', () {
    final zero = P2pRates.fromJson({'usdToBdt': 0, 'minutesPerUsd': -1});
    expect(zero.usdToBdt, P2pRates.fallback.usdToBdt);
    expect(zero.minutesPerUsd, P2pRates.fallback.minutesPerUsd);

    final missing = P2pRates.fromJson({});
    expect(missing.usdToBdt, P2pRates.fallback.usdToBdt);
    expect(missing.minutesPerUsd, P2pRates.fallback.minutesPerUsd);
  });

  test('payment sheet no longer hardcodes the conversion rate', () {
    final source = File(
      'lib/features/chat/views/widgets/send_payment_sheet.dart',
    ).readAsStringSync();
    expect(source.contains('_usdToBdtRate = 120'), isFalse);
    expect(source.contains('amt * 7'), isFalse);
    expect(source.contains('_rates.minutesPerUsd'), isTrue);
  });
}
