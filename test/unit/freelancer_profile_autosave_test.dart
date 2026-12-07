import 'package:flutter_test/flutter_test.dart';
import 'package:livocal/features/freelancer/models/freelancer_profile.dart';

void main() {
  test('autosave map never overwrites public identity or publish state', () {
    final profile = FreelancerProfile(
      ownerUid: 'uid',
      slug: 'prithibi',
      username: 'prithibi',
      displayName: 'Prithibi',
      published: true,
      updatedAt: DateTime.utc(2026, 12, 8),
    );

    final map = profile.toEditableMap();

    expect(map.containsKey('slug'), isFalse);
    expect(map.containsKey('username'), isFalse);
    expect(map.containsKey('published'), isFalse);
    expect(map.containsKey('ratingAvg'), isFalse);
    expect(map.containsKey('ratingCount'), isFalse);
    expect(map['displayName'], 'Prithibi');
  });
}
