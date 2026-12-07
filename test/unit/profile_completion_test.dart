import 'package:flutter_test/flutter_test.dart';
import 'package:livocal/features/freelancer/models/freelancer_profile.dart';
import 'package:livocal/features/freelancer/services/profile_completion.dart';

void main() {
  test('empty profile scores zero and points at the photo first', () {
    final profile = FreelancerProfile(
      ownerUid: 'uid',
      slug: 'prithibi',
      displayName: 'Prithibi',
      updatedAt: DateTime.utc(2026, 12, 8),
    );

    final completion = ProfileCompletion.compute(profile);

    expect(completion.score, 0);
    expect(completion.isComplete, isFalse);
    expect(completion.nextItem?.id, 'avatar');
  });

  test('filled profile reaches 100 percent', () {
    final profile = FreelancerProfile(
      ownerUid: 'uid',
      slug: 'prithibi',
      displayName: 'Prithibi',
      avatarUrl: 'https://example.com/a.jpg',
      coverUrl: 'https://example.com/c.jpg',
      headline: 'Flutter developer',
      bio: 'x' * 60,
      skills: const ['Flutter', 'Dart', 'UI'],
      rateAmount: 25,
      services: const ['{"title":"App","from":"100"}'],
      portfolio: const ['{"label":"Project","url":"https://example.com"}'],
      experience: const ['{"role":"Dev","company":"Livocal"}'],
      published: true,
      updatedAt: DateTime.utc(2026, 12, 8),
    );

    final completion = ProfileCompletion.compute(profile);

    expect(completion.score, 100);
    expect(completion.isComplete, isTrue);
    expect(completion.nextItem, isNull);
  });
}
