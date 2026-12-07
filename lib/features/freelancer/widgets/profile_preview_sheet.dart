import 'package:flutter/material.dart';

import 'package:livocal/features/freelancer/models/freelancer_profile.dart';
import 'package:livocal/features/freelancer/widgets/profile_link_actions.dart';
import 'package:livocal/theme/app_colors.dart';

/// Quick phone-frame preview of the public profile before publishing.
Future<void> showProfilePreviewSheet(
  BuildContext context, {
  required FreelancerProfile profile,
  required String Function(String key) t,
}) {
  final isDark = Theme.of(context).brightness == Brightness.dark;
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    builder: (ctx) => DraggableScrollableSheet(
      expand: false,
      initialChildSize: 0.9,
      minChildSize: 0.55,
      maxChildSize: 0.96,
      builder: (ctx, scrollController) => Container(
        decoration: BoxDecoration(
          color: isDark ? AppColors.darkBackground : AppColors.lightBackground,
          borderRadius: const BorderRadius.vertical(top: Radius.circular(26)),
        ),
        child: ListView(
          controller: scrollController,
          padding: const EdgeInsets.fromLTRB(16, 10, 16, 24),
          children: [
            Center(
              child: Container(
                width: 38,
                height: 4,
                decoration: BoxDecoration(
                  color: Colors.grey.withValues(alpha: 0.4),
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
            ),
            const SizedBox(height: 14),
            Row(
              children: [
                Expanded(
                  child: Text(
                    t('previewPublicPage'),
                    style: const TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                IconButton(
                  onPressed: () => Navigator.pop(ctx),
                  icon: const Icon(Icons.close_rounded, size: 20),
                ),
              ],
            ),
            const SizedBox(height: 10),
            _PreviewCard(profile: profile, t: t),
            const SizedBox(height: 16),
            FilledButton.icon(
              onPressed: () => ProfileLinkActions.open(profile.publicUrl),
              icon: const Icon(Icons.open_in_new_rounded, size: 18),
              label: Text(t('previewPublicPage')),
              style: FilledButton.styleFrom(
                backgroundColor: AppColors.primary,
                foregroundColor: Colors.white,
                minimumSize: const Size(double.infinity, 48),
              ),
            ),
          ],
        ),
      ),
    ),
  );
}

class _PreviewCard extends StatelessWidget {
  final FreelancerProfile profile;
  final String Function(String key) t;

  const _PreviewCard({required this.profile, required this.t});

  @override
  Widget build(BuildContext context) {
    final accent = switch (profile.accentColor) {
      'blue' => const Color(0xFF60A5FA),
      'violet' => const Color(0xFFA78BFA),
      'amber' => const Color(0xFFFBBF24),
      'rose' => const Color(0xFFFB7185),
      _ => AppColors.primary,
    };
    final name = profile.displayName.trim().isEmpty
        ? t('freelancerProfile')
        : profile.displayName.trim();
    final headline = profile.headline.trim().isEmpty
        ? t('freelancerProfileSub')
        : profile.headline.trim();
    final initial = name.isEmpty ? 'L' : name[0].toUpperCase();
    final cover = profile.coverUrl.trim();
    final avatar = profile.avatarUrl.trim();
    final services = profile.serviceEntries;
    final projects = profile.portfolioEntries;

    return Center(
      child: Container(
        constraints: const BoxConstraints(maxWidth: 340),
        decoration: BoxDecoration(
          color: const Color(0xFF04070D),
          borderRadius: BorderRadius.circular(30),
          border: Border.all(color: Colors.white12, width: 6),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: 0.35),
              blurRadius: 30,
              offset: const Offset(0, 14),
            ),
          ],
        ),
        clipBehavior: Clip.antiAlias,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            SizedBox(
              height: 120,
              child: Stack(
                fit: StackFit.expand,
                children: [
                  if (cover.startsWith('http'))
                    Image.network(
                      cover,
                      fit: BoxFit.cover,
                      errorBuilder: (_, __, ___) => _cover(accent),
                    )
                  else
                    _cover(accent),
                  const DecoratedBox(
                    decoration: BoxDecoration(
                      gradient: LinearGradient(
                        begin: Alignment.topCenter,
                        end: Alignment.bottomCenter,
                        colors: [Colors.transparent, Color(0xDD04070D)],
                      ),
                    ),
                  ),
                  Positioned(
                    left: 14,
                    bottom: 10,
                    child: Row(
                      children: [
                        Container(
                          width: 48,
                          height: 48,
                          decoration: BoxDecoration(
                            color: const Color(0xFF04070D),
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(color: Colors.white24, width: 2),
                          ),
                          clipBehavior: Clip.antiAlias,
                          child: avatar.startsWith('http')
                              ? Image.network(
                                  avatar,
                                  fit: BoxFit.cover,
                                  errorBuilder: (_, __, ___) =>
                                      _avatar(initial, accent),
                                )
                              : _avatar(initial, accent),
                        ),
                        const SizedBox(width: 10),
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              name,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                fontSize: 15,
                                fontWeight: FontWeight.w800,
                                color: Colors.white,
                              ),
                            ),
                            Text(
                              headline,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                fontSize: 9.5,
                                color: Colors.white60,
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(14, 12, 14, 16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: [
                      _pill(
                        icon: profile.published
                            ? Icons.public_rounded
                            : Icons.visibility_off_outlined,
                        label: profile.published
                            ? t('publishedStatus')
                            : t('unpublishedStatus'),
                        color: profile.published ? accent : Colors.amber,
                      ),
                      if (profile.ratingCount > 0)
                        _pill(
                          icon: Icons.star_rounded,
                          label:
                              '${profile.ratingAvg.toStringAsFixed(1)} · ${profile.ratingCount}',
                          color: Colors.amber,
                        ),
                    ],
                  ),
                  if (profile.bio.trim().isNotEmpty) ...[
                    const SizedBox(height: 12),
                    Text(
                      profile.bio.trim(),
                      maxLines: 3,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 11,
                        height: 1.5,
                        color: Colors.white70,
                      ),
                    ),
                  ],
                  if (services.isNotEmpty) ...[
                    const SizedBox(height: 12),
                    const Text(
                      'SERVICES',
                      style: TextStyle(
                        fontSize: 8.5,
                        letterSpacing: 1.2,
                        fontWeight: FontWeight.w800,
                        color: Colors.white38,
                      ),
                    ),
                    const SizedBox(height: 5),
                    ...services.take(2).map(
                          (service) => Padding(
                            padding: const EdgeInsets.only(bottom: 4),
                            child: Row(
                              children: [
                                Icon(Icons.check_circle_outline_rounded,
                                    size: 12, color: accent),
                                const SizedBox(width: 5),
                                Expanded(
                                  child: Text(
                                    service['title'] ?? '',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                      fontSize: 10.5,
                                      color: Colors.white,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                  ],
                  if (projects.isNotEmpty) ...[
                    const SizedBox(height: 10),
                    const Text(
                      'WORK',
                      style: TextStyle(
                        fontSize: 8.5,
                        letterSpacing: 1.2,
                        fontWeight: FontWeight.w800,
                        color: Colors.white38,
                      ),
                    ),
                    const SizedBox(height: 5),
                    ...projects.take(2).map(
                          (project) => Padding(
                            padding: const EdgeInsets.only(bottom: 4),
                            child: Row(
                              children: [
                                Icon(Icons.layers_outlined,
                                    size: 12, color: accent),
                                const SizedBox(width: 5),
                                Expanded(
                                  child: Text(
                                    project['label'] ?? '',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                      fontSize: 10.5,
                                      color: Colors.white,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                  ],
                  const SizedBox(height: 14),
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.symmetric(vertical: 10),
                    decoration: BoxDecoration(
                      color: accent,
                      borderRadius: BorderRadius.circular(999),
                    ),
                    alignment: Alignment.center,
                    child: const Text(
                      'Book a call',
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w800,
                        color: Color(0xFF04120C),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _cover(Color accent) {
    return DecoratedBox(
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [accent.withValues(alpha: 0.85), const Color(0xFF0B1422)],
        ),
      ),
    );
  }

  Widget _avatar(String initial, Color accent) {
    return DecoratedBox(
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: [accent, accent.withValues(alpha: 0.65)],
        ),
      ),
      child: Center(
        child: Text(
          initial,
          style: const TextStyle(
            fontSize: 22,
            fontWeight: FontWeight.w800,
            color: Color(0xFF04120C),
          ),
        ),
      ),
    );
  }

  Widget _pill({
    required IconData icon,
    required String label,
    required Color color,
  }) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 4),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.14),
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: color.withValues(alpha: 0.4)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 10, color: color),
          const SizedBox(width: 4),
          Text(
            label,
            style: TextStyle(
              fontSize: 8.5,
              fontWeight: FontWeight.w700,
              color: color,
            ),
          ),
        ],
      ),
    );
  }
}
