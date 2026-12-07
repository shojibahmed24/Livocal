import 'package:livocal/features/freelancer/models/freelancer_profile.dart';

class ProfileCompletionItem {
  final String id;
  final String labelKey;
  final int weight;
  final bool done;

  const ProfileCompletionItem({
    required this.id,
    required this.labelKey,
    required this.weight,
    required this.done,
  });
}

/// Calculates how complete a freelancer profile is and what to fix next.
class ProfileCompletion {
  final List<ProfileCompletionItem> items;

  const ProfileCompletion({required this.items});

  int get score {
    final total = items.fold<int>(0, (sum, item) => sum + item.weight);
    if (total == 0) return 0;
    final done = items
        .where((item) => item.done)
        .fold<int>(0, (sum, item) => sum + item.weight);
    return ((done / total) * 100).round().clamp(0, 100);
  }

  bool get isComplete => score >= 100;

  ProfileCompletionItem? get nextItem {
    for (final item in items) {
      if (!item.done) return item;
    }
    return null;
  }

  static ProfileCompletion compute(FreelancerProfile profile) {
    final bio = profile.bio.trim();
    return ProfileCompletion(
      items: [
        ProfileCompletionItem(
          id: 'avatar',
          labelKey: 'avatarLabel',
          weight: 10,
          done: profile.avatarUrl.trim().isNotEmpty,
        ),
        ProfileCompletionItem(
          id: 'cover',
          labelKey: 'coverImage',
          weight: 10,
          done: profile.coverUrl.trim().isNotEmpty,
        ),
        ProfileCompletionItem(
          id: 'headline',
          labelKey: 'headlineLabel',
          weight: 10,
          done: profile.headline.trim().isNotEmpty,
        ),
        ProfileCompletionItem(
          id: 'bio',
          labelKey: 'bioLabel',
          weight: 10,
          done: bio.length >= 60,
        ),
        ProfileCompletionItem(
          id: 'skills',
          labelKey: 'skillsLabel',
          weight: 10,
          done: profile.skills.length >= 3,
        ),
        ProfileCompletionItem(
          id: 'rate',
          labelKey: 'rateLabel',
          weight: 10,
          done: profile.rateAmount > 0,
        ),
        ProfileCompletionItem(
          id: 'services',
          labelKey: 'servicesLabel',
          weight: 10,
          done: profile.services.isNotEmpty,
        ),
        ProfileCompletionItem(
          id: 'portfolio',
          labelKey: 'portfolioLabel',
          weight: 10,
          done: profile.portfolio.isNotEmpty,
        ),
        ProfileCompletionItem(
          id: 'experience',
          labelKey: 'experienceLabel',
          weight: 10,
          done: profile.experience.isNotEmpty || profile.education.isNotEmpty,
        ),
        ProfileCompletionItem(
          id: 'published',
          labelKey: 'publishPage',
          weight: 10,
          done: profile.published,
        ),
      ],
    );
  }
}
