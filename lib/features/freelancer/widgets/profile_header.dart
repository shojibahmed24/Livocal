import 'package:flutter/material.dart';

import 'package:livocal/features/freelancer/models/freelancer_profile.dart';
import 'package:livocal/features/freelancer/widgets/profile_link_card.dart';
import 'package:livocal/features/freelancer/widgets/username_editor.dart';

/// Link card plus the server-managed rating row.
class ProfileHeader extends StatelessWidget {
  final FreelancerProfile profile;
  final String Function(String key) t;
  final Color textColor;
  final Color muted;
  final VoidCallback onCopy;
  final VoidCallback onShare;
  final VoidCallback onPreview;
  final VoidCallback onRegenerate;
  final VoidCallback onQr;
  final VoidCallback onGuestCall;
  final VoidCallback onPublish;
  final VoidCallback onUpdated;

  const ProfileHeader({
    super.key,
    required this.profile,
    required this.t,
    required this.textColor,
    required this.muted,
    required this.onUpdated,
    required this.onPublish,
    required this.onCopy,
    required this.onShare,
    required this.onPreview,
    required this.onRegenerate,
    required this.onQr,
    required this.onGuestCall,
  });

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        UsernameEditor(
          profile: profile,
          t: t,
          textColor: textColor,
          muted: muted,
          onUpdated: onUpdated,
        ),
        const SizedBox(height: 12),
        ProfileLinkCard(
          url: profile.publicUrl,
          published: profile.published,
          t: t,
          onCopy: onCopy,
          onShare: onShare,
          onPreview: onPreview,
          onRegenerate: onRegenerate,
          onQr: onQr,
          onGuestCall: onGuestCall,
          onPublish: onPublish,
        ),
      ],
    );
  }
}
