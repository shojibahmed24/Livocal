import 'package:flutter/material.dart';

import 'package:livocal/features/freelancer/models/freelancer_profile.dart';
import 'package:livocal/features/freelancer/widgets/accent_picker.dart';
import 'package:livocal/features/freelancer/widgets/profile_stat_pill.dart';
import 'package:livocal/theme/app_colors.dart';

/// Premium cover + avatar + identity header for the profile studio.
class ProfileHero extends StatelessWidget {
  final FreelancerProfile profile;
  final String Function(String key) t;
  final VoidCallback onPreview;
  final VoidCallback onShare;
  final VoidCallback onQr;
  final VoidCallback onGuestCall;
  final VoidCallback onEditMedia;

  const ProfileHero({
    super.key,
    required this.profile,
    required this.t,
    required this.onPreview,
    required this.onShare,
    required this.onQr,
    required this.onGuestCall,
    required this.onEditMedia,
  });

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final accent = AccentPicker.options[profile.accentColor] ??
        AccentPicker.options['emerald']!;
    final textColor =
        isDark ? AppColors.darkTextPrimary : AppColors.lightTextPrimary;
    final muted =
        isDark ? AppColors.darkTextSecondary : AppColors.lightTextSecondary;
    final surface = isDark ? AppColors.darkSurface : Colors.white;
    final cover = profile.coverUrl.trim();
    final avatar = profile.avatarUrl.trim();
    final name = profile.displayName.trim().isEmpty
        ? t('freelancerProfile')
        : profile.displayName.trim();
    final headline = profile.headline.trim().isEmpty
        ? t('freelancerProfileSub')
        : profile.headline.trim();

    return Container(
      decoration: BoxDecoration(
        color: surface,
        borderRadius: BorderRadius.circular(22),
        border: Border.all(
          color: isDark
              ? Colors.white.withValues(alpha: 0.08)
              : const Color(0xFFE2E8F0),
        ),
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            height: 150,
            child: Stack(
              fit: StackFit.expand,
              children: [
                if (cover.startsWith('http'))
                  Image.network(
                    cover,
                    fit: BoxFit.cover,
                    errorBuilder: (_, __, ___) => _coverFallback(accent),
                  )
                else
                  _coverFallback(accent),
                const DecoratedBox(
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topCenter,
                      end: Alignment.bottomCenter,
                      colors: [Colors.transparent, Color(0xCC04070D)],
                    ),
                  ),
                ),
                Positioned(
                  left: 12,
                  top: 12,
                  child: _StatusPill(
                    label: profile.published
                        ? t('publishedStatus')
                        : t('unpublishedStatus'),
                    color: profile.published ? AppColors.primary : Colors.amber,
                    icon: profile.published
                        ? Icons.public_rounded
                        : Icons.visibility_off_outlined,
                  ),
                ),
                Positioned(
                  right: 12,
                  top: 12,
                  child: IconButton(
                    onPressed: onEditMedia,
                    style: IconButton.styleFrom(
                      backgroundColor: Colors.black.withValues(alpha: 0.35),
                      foregroundColor: Colors.white,
                    ),
                    icon: const Icon(Icons.photo_camera_outlined, size: 18),
                  ),
                ),
              ],
            ),
          ),
          Transform.translate(
            offset: const Offset(0, -34),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 0),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      GestureDetector(
                        onTap: onEditMedia,
                        child: Container(
                          width: 86,
                          height: 86,
                          decoration: BoxDecoration(
                            color: surface,
                            borderRadius: BorderRadius.circular(24),
                            border: Border.all(color: surface, width: 3),
                            boxShadow: [
                              BoxShadow(
                                color: Colors.black.withValues(alpha: 0.18),
                                blurRadius: 18,
                                offset: const Offset(0, 6),
                              ),
                            ],
                          ),
                          clipBehavior: Clip.antiAlias,
                          child: avatar.startsWith('http')
                              ? Image.network(
                                  avatar,
                                  fit: BoxFit.cover,
                                  errorBuilder: (_, __, ___) =>
                                      _avatarFallback(name, accent),
                                )
                              : _avatarFallback(name, accent),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Padding(
                          padding: const EdgeInsets.only(top: 34, bottom: 6),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                name,
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(
                                  fontSize: 22,
                                  height: 1.15,
                                  fontWeight: FontWeight.w800,
                                  color: textColor,
                                ),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                headline,
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(
                                  fontSize: 12.5,
                                  height: 1.35,
                                  color: muted,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Wrap(
                    spacing: 7,
                    runSpacing: 6,
                    children: [
                      _AvailabilityPill(
                        label: t(_availabilityKey(profile.availability)),
                        available: profile.availability != 'busy',
                      ),
                      if (profile.ratingCount > 0)
                        ProfileStatPill(
                          icon: Icons.star_rounded,
                          label:
                              '${profile.ratingAvg.toStringAsFixed(1)} · ${profile.ratingCount}',
                          color: Colors.amber,
                        ),
                      if (profile.viewCount > 0)
                        ProfileStatPill(
                          icon: Icons.visibility_outlined,
                          label: '${profile.viewCount}',
                          color: muted,
                        ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      _HeroAction(
                        icon: Icons.open_in_new_rounded,
                        label: t('previewShort'),
                        onTap: onPreview,
                      ),
                      _HeroAction(
                        icon: Icons.ios_share_rounded,
                        label: t('shareLink'),
                        onTap: onShare,
                      ),
                      _HeroAction(
                        icon: Icons.qr_code_2_rounded,
                        label: t('qrCode'),
                        onTap: onQr,
                      ),
                      _HeroAction(
                        icon: Icons.mic_none_rounded,
                        label: t('guestCall'),
                        onTap: onGuestCall,
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  String _availabilityKey(String value) {
    switch (value) {
      case 'part_time':
        return 'availPartTime';
      case 'busy':
        return 'availBusy';
      default:
        return 'availFullTime';
    }
  }

  Widget _coverFallback(Color accent) {
    return DecoratedBox(
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [
            accent.withValues(alpha: 0.85),
            const Color(0xFF0B1422),
          ],
        ),
      ),
      child: Stack(
        children: [
          Positioned(
            top: -30,
            right: -20,
            child: _Glow(size: 130, color: accent),
          ),
          Positioned(
            bottom: -40,
            left: 30,
            child: _Glow(
              size: 110,
              color: Colors.white.withValues(alpha: 0.14),
            ),
          ),
        ],
      ),
    );
  }

  Widget _avatarFallback(String name, Color accent) {
    final initial = name.trim().isEmpty ? 'L' : name.trim()[0].toUpperCase();
    return DecoratedBox(
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: [accent, accent.withValues(alpha: 0.6)],
        ),
      ),
      child: Center(
        child: Text(
          initial,
          style: const TextStyle(
            fontSize: 32,
            fontWeight: FontWeight.w800,
            color: Color(0xFF04120C),
          ),
        ),
      ),
    );
  }
}

class _Glow extends StatelessWidget {
  final double size;
  final Color color;

  const _Glow({required this.size, required this.color});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.28),
        shape: BoxShape.circle,
      ),
    );
  }
}

class _StatusPill extends StatelessWidget {
  final String label;
  final Color color;
  final IconData icon;

  const _StatusPill({
    required this.label,
    required this.color,
    required this.icon,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.16),
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: color.withValues(alpha: 0.4)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 12, color: color),
          const SizedBox(width: 5),
          Text(
            label,
            style: TextStyle(
              fontSize: 10.5,
              fontWeight: FontWeight.w700,
              color: color,
            ),
          ),
        ],
      ),
    );
  }
}

class _AvailabilityPill extends StatelessWidget {
  final String label;
  final bool available;

  const _AvailabilityPill({required this.label, required this.available});

  @override
  Widget build(BuildContext context) {
    final color = available ? AppColors.primary : Colors.amber;
    return ProfileStatPill(
      icon: Icons.circle,
      label: label,
      color: color,
      filled: true,
    );
  }
}

class _HeroAction extends StatelessWidget {
  final IconData icon;
  final String label;
  final VoidCallback onTap;

  const _HeroAction({
    required this.icon,
    required this.label,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final muted =
        isDark ? AppColors.darkTextSecondary : AppColors.lightTextSecondary;
    return Expanded(
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 5),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(icon, size: 19, color: AppColors.primary),
              const SizedBox(height: 4),
              Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 9.5, color: muted),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
