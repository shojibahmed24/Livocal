import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'package:share_plus/share_plus.dart';
import 'package:livocal/shared/models/user.dart';
import 'package:livocal/shared/ui/livocal_app_bar.dart';
import 'package:livocal/shared/ui/livocal_avatar.dart';
import 'package:livocal/shared/utils/app_localizations.dart';
import 'package:livocal/shared/utils/snackbars.dart';
import 'package:livocal/theme/app_colors.dart';
import 'package:livocal/theme/app_tokens.dart';
import 'package:livocal/theme/text_theme.dart';

class QrCodeScreen extends ConsumerWidget {
  final User user;

  const QrCodeScreen({super.key, required this.user});

  String get _inviteLink {
    final digits = user.phone
        .getFormattedNumber()
        .replaceAll(RegExp(r'[^0-9]'), '');
    return 'https://livocal.app/add/$digits';
  }

  void _shareQrCode(BuildContext context, WidgetRef ref) {
    HapticFeedback.lightImpact();
    Share.share(
      AppStrings.trParams(ref, 'shareQrInviteText', {'link': _inviteLink}),
    );
  }

  void _copyLink(BuildContext context, WidgetRef ref) {
    HapticFeedback.lightImpact();
    Clipboard.setData(ClipboardData(text: _inviteLink));
    showSnackBar(
      context: context,
      content: AppStrings.tr(ref, 'inviteLinkCopied'),
      type: SnacBarType.info,
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final cardBg = isDark ? AppColors.darkSurfaceContainer : Colors.white;
    final fg = isDark ? AppColors.darkTextPrimary : AppColors.lightTextPrimary;

    return Scaffold(
      appBar: livocalAppBar(
        context,
        title: Text(
          AppStrings.tr(ref, 'qrCode'),
          style: TextStyle(
            fontFamily: CustomTextTheme.display,
            fontSize: 19,
            fontWeight: FontWeight.w700,
            letterSpacing: -0.2,
            color: fg,
          ),
        ),
        actions: [
          IconButton(
            tooltip: AppStrings.tr(ref, 'shareQrCode'),
            icon: Icon(Icons.share_rounded, color: fg),
            onPressed: () => _shareQrCode(context, ref),
          ),
        ],
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 20),
          child: Column(
            children: [
              // QR Card
              Container(
                width: double.infinity,
                padding:
                    const EdgeInsets.symmetric(horizontal: 24, vertical: 28),
                decoration: BoxDecoration(
                  color: cardBg,
                  borderRadius: BorderRadius.circular(AppRadius.radiusXl),
                  boxShadow: [
                    BoxShadow(
                      color:
                          Colors.black.withValues(alpha: isDark ? 0.35 : 0.08),
                      blurRadius: 20,
                      offset: const Offset(0, 6),
                    ),
                  ],
                ),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    // Avatar
                    LivocalAvatar(
                      name: user.name,
                      imageUrl: user.avatarUrl,
                      size: 72,
                      ring: AvatarRing.brand,
                    ),
                    const SizedBox(height: 12),
                    Text(
                      user.name,
                      style: TextStyle(
                        fontSize: 20,
                        fontWeight: FontWeight.bold,
                        color: isDark ? Colors.white : Colors.black87,
                      ),
                      textAlign: TextAlign.center,
                    ),
                    const SizedBox(height: 4),
                    Text(
                      user.phone.getFormattedNumber(),
                      style: TextStyle(
                        fontSize: 14,
                        color: isDark
                            ? const Color(0xFF8A96B2)
                            : Colors.grey.shade600,
                      ),
                    ),
                    const SizedBox(height: 24),

                    // Crisp QR Code Matrix
                    Container(
                      padding: const EdgeInsets.all(16),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(AppRadius.radiusLg),
                        border: Border.all(color: Colors.black12, width: 1),
                      ),
                      child: QrImageView(
                        data: _inviteLink,
                        version: QrVersions.auto,
                        size: 200,
                        backgroundColor: Colors.white,
                      ),
                    ),
                    const SizedBox(height: 20),
                    Text(
                      AppStrings.tr(ref, 'livocalContact'),
                      style: const TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w600,
                        letterSpacing: 0.5,
                        color: AppColors.primary,
                      ),
                    ),
                  ],
                ),
              ),

              const SizedBox(height: 24),
              Text(
                AppStrings.tr(ref, 'qrCodeDesc'),
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontSize: 13,
                  height: 1.4,
                  color:
                      isDark ? const Color(0xFF8A96B2) : Colors.grey.shade600,
                ),
              ),
              const SizedBox(height: 28),

              // Action Buttons
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      style: OutlinedButton.styleFrom(
                        padding: const EdgeInsets.symmetric(vertical: 14),
                        shape: RoundedRectangleBorder(
                          borderRadius:
                              BorderRadius.circular(AppRadius.radiusLg),
                        ),
                        side: BorderSide(
                          color: isDark ? Colors.white24 : Colors.black12,
                        ),
                      ),
                      onPressed: () => _copyLink(context, ref),
                      icon: const Icon(Icons.link_rounded, size: 20),
                      label: Text(AppStrings.tr(ref, 'copyLink')),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: ElevatedButton.icon(
                      style: ElevatedButton.styleFrom(
                        backgroundColor: AppColors.primary,
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(vertical: 14),
                        shape: RoundedRectangleBorder(
                          borderRadius:
                              BorderRadius.circular(AppRadius.radiusLg),
                        ),
                      ),
                      onPressed: () => _shareQrCode(context, ref),
                      icon: const Icon(Icons.share_rounded, size: 20),
                      label: Text(AppStrings.tr(ref, 'shareQrCode')),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

