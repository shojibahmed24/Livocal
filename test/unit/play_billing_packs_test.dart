import 'package:flutter_test/flutter_test.dart';
import 'package:livocal/shared/services/play_packs.dart';

void main() {
  test('maps the three official packs', () {
    expect(PlayPacks.byProductId('livocal_minutes_60')?.packId, 'starter_60');
    expect(PlayPacks.byProductId('livocal_minutes_180')?.minutes, 180);
    expect(PlayPacks.byProductId('livocal_minutes_500')?.packId, 'agency_500');
    expect(PlayPacks.byPackId('pro_180')?.productId, 'livocal_minutes_180');
    expect(PlayPacks.all.length, 3);
  });

  test('unknown ids return null', () {
    expect(PlayPacks.byProductId('livocal_minutes_150'), isNull);
    expect(PlayPacks.byPackId('nope'), isNull);
  });
}
