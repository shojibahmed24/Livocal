import 'package:flutter/material.dart';

import 'package:livocal/features/freelancer/models/freelancer_profile.dart';
import 'package:livocal/shared/widgets/image_upload_button.dart';
import 'package:livocal/theme/app_colors.dart';

/// Cover image with upload and remove actions.
class CoverImageField extends StatelessWidget {
  final FreelancerProfile profile;
  final String Function(String key) t;
  final void Function(void Function(FreelancerProfile)) mutate;

  const CoverImageField({
    super.key,
    required this.profile,
    required this.t,
    required this.mutate,
  });

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final muted =
        isDark ? AppColors.darkTextSecondary : AppColors.lightTextSecondary;
    final coverUrl = profile.coverUrl.trim();
    final hasCover = coverUrl.startsWith('http');

    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            t('coverImage').toUpperCase(),
            style: TextStyle(
              fontSize: 10.5,
              letterSpacing: 0.6,
              fontWeight: FontWeight.w700,
              color: muted,
            ),
          ),
          const SizedBox(height: 6),
          Container(
            height: 110,
            width: double.infinity,
            clipBehavior: Clip.antiAlias,
            decoration: BoxDecoration(
              color: isDark
                  ? Colors.white.withValues(alpha: 0.04)
                  : Colors.black.withValues(alpha: 0.04),
              borderRadius: BorderRadius.circular(12),
            ),
            child: hasCover
                ? Image.network(
                    coverUrl,
                    fit: BoxFit.cover,
                    errorBuilder: (_, __, ___) =>
                        Icon(Icons.image_outlined, size: 30, color: muted),
                  )
                : Icon(Icons.image_outlined, size: 30, color: muted),
          ),
          const SizedBox(height: 6),
          Row(
            children: [
              Expanded(
                child: ImageUploadButton(
                  folder: 'cover',
                  t: t,
                  onUploaded: (url) => mutate((p) => p.coverUrl = url),
                ),
              ),
              if (coverUrl.isNotEmpty) ...[
                const SizedBox(width: 8),
                IconButton(
                  onPressed: () => mutate((p) => p.coverUrl = ''),
                  tooltip: t('removeImage'),
                  icon: const Icon(Icons.delete_outline_rounded, size: 18),
                  color: muted,
                ),
              ],
            ],
          ),
        ],
      ),
    );
  }
}
