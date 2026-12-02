import 'package:flutter_test/flutter_test.dart';
import 'package:livocal/shared/models/minute_pack.dart';

void main() {
  group('MinutePack parsing', () {
    test('parses the backend map and sorts by minutes', () {
      final packs = MinutePack.parsePacks({
        'pro_180': {
          'id': 'pro_180',
          'name': 'Freelancer Pro',
          'baseMinutes': 180,
          'priceBdt': 3000,
          'priceUsdt': 25,
        },
        'starter_60': {
          'id': 'starter_60',
          'name': 'Starter',
          'baseMinutes': 60,
          'priceBdt': 1200,
          'priceUsdt': 10,
        },
      });

      expect(packs.length, 2);
      expect(packs.first.id, 'starter_60');
      expect(packs.last.id, 'pro_180');
      expect(packs.last.baseMinutes, 180);
      expect(packs.last.priceBdt, 3000);
      expect(packs.last.priceUsdt, 25);
    });

    test('accepts minutes/bdt/usdt aliases', () {
      final pack = MinutePack.fromJson('custom', {
        'name': 'Custom',
        'minutes': '90',
        'bdt': 1500,
        'usdt': '12',
      });

      expect(pack.id, 'custom');
      expect(pack.baseMinutes, 90);
      expect(pack.priceBdt, 1500);
      expect(pack.priceUsdt, 12);
    });

    test('ignores malformed entries and empty payloads', () {
      expect(MinutePack.parsePacks(null), isEmpty);
      expect(MinutePack.parsePacks('bad'), isEmpty);
      final packs = MinutePack.parsePacks({
        'good': {
          'baseMinutes': 30,
          'priceBdt': 600,
          'priceUsdt': 5,
        },
        'bad': 'not-a-map',
      });
      expect(packs.length, 1);
      expect(packs.single.name, 'good');
    });
  });
}
