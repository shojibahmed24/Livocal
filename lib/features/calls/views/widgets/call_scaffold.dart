import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:livocal/theme/app_colors.dart';

/// Shared shell for incoming / outgoing voice calls.
///
/// Direction "Calm Studio": one quiet hierarchy and one primary action.
/// Wordmark -> identity -> one status line -> content -> action dock.
/// AI/language details live in a sheet instead of a stack of chips.
class CallScaffold extends StatelessWidget {
  final String peerName;
  final String peerAvatar;
  final String? peerPhone;
  final String statusText;
  final Color? statusColor;
  final Animation<double>? pulseAnimation;
  final Widget? middleWidget;
  final Widget? subStatus;
  final Widget bottomWidget;
  final List<Widget>? topActions;
  final bool showWordmark;

  const CallScaffold({
    super.key,
    required this.peerName,
    required this.peerAvatar,
    this.peerPhone,
    required this.statusText,
    this.statusColor,
    this.pulseAnimation,
    this.middleWidget,
    this.subStatus,
    required this.bottomWidget,
    this.topActions,
    this.showWordmark = true,
  });

  static String getInitials(String name) {
    final clean = name.trim();
    if (clean.isEmpty) return '?';
    final parts = clean.split(RegExp(r'\s+'));
    if (parts.length >= 2 && parts[0].isNotEmpty && parts[1].isNotEmpty) {
      return '${parts[0][0]}${parts[1][0]}'.toUpperCase();
    }
    return clean.substring(0, clean.length >= 2 ? 2 : 1).toUpperCase();
  }

  Widget _initials(double size) {
    return Container(
      width: size,
      height: size,
      decoration: const BoxDecoration(
        shape: BoxShape.circle,
        gradient: AppColors.brandGradient,
      ),
      alignment: Alignment.center,
      child: Text(
        getInitials(peerName),
        style: TextStyle(
          color: Colors.white,
          fontSize: size * 0.32,
          fontWeight: FontWeight.w700,
          letterSpacing: 1.2,
        ),
      ),
    );
  }

  Widget _avatar(double size) {
    final inner = peerAvatar.isNotEmpty
        ? CachedNetworkImage(
            imageUrl: peerAvatar,
            fit: BoxFit.cover,
            placeholder: (_, __) => _initials(size),
            errorWidget: (_, __, ___) => _initials(size),
          )
        : _initials(size);

    return Container(
      width: size,
      height: size,
      padding: const EdgeInsets.all(2.5),
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        gradient: AppColors.brandGradient,
        boxShadow: [
          BoxShadow(
            color: AppColors.primary.withValues(alpha: 0.30),
            blurRadius: 44,
            spreadRadius: 2,
          ),
        ],
      ),
      child: ClipOval(child: inner),
    );
  }

  Widget _pulsingAvatar(double size, bool isDark) {
    final accent = isDark ? AppColors.accent : AppColors.primary;
    final box = size * 1.52;

    return SizedBox(
      width: box,
      height: box,
      child: Stack(
        alignment: Alignment.center,
        children: [
          // Single soft halo replaces the two competing pulse rings.
          Container(
            width: size * 1.45,
            height: size * 1.45,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              gradient: RadialGradient(
                colors: [
                  accent.withValues(alpha: isDark ? 0.12 : 0.10),
                  accent.withValues(alpha: 0.0),
                ],
              ),
            ),
          ),
          if (pulseAnimation != null)
            AnimatedBuilder(
              animation: pulseAnimation!,
              builder: (context, child) {
                final t = pulseAnimation!.value;
                final d = size * (1.26 + 0.05 * t);
                return Container(
                  width: d,
                  height: d,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    border: Border.all(
                      color: accent.withValues(alpha: 0.22 - 0.10 * t),
                      width: 1.2,
                    ),
                  ),
                );
              },
            ),
          _avatar(size),
        ],
      ),
    );
  }

  Widget _wordmark(bool isDark) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 8,
          height: 8,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            color: isDark ? AppColors.accent : AppColors.primary,
            boxShadow: [
              BoxShadow(
                color: (isDark ? AppColors.accent : AppColors.primary)
                    .withValues(alpha: 0.55),
                blurRadius: 9,
              ),
            ],
          ),
        ),
        const SizedBox(width: 8),
        Text(
          'Livocal',
          style: TextStyle(
            color:
                isDark ? AppColors.darkTextPrimary : AppColors.lightTextPrimary,
            fontSize: 14,
            fontWeight: FontWeight.w800,
            letterSpacing: -0.2,
          ),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final accent = isDark ? AppColors.accent : AppColors.primary;
    final textPrimary =
        isDark ? AppColors.darkTextPrimary : AppColors.lightTextPrimary;
    final textSecondary =
        isDark ? AppColors.darkTextSecondary : AppColors.lightTextSecondary;
    final onStatus = statusColor ??
        (isDark ? const Color(0xFFAAB4FF) : AppColors.primaryDark);

    return Scaffold(
      backgroundColor:
          isDark ? AppColors.darkBackground : AppColors.lightBackground,
      body: DecoratedBox(
        decoration: BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: isDark
                ? const [
                    Color(0xFF0C1224),
                    AppColors.darkBackground,
                    Color(0xFF070A14),
                  ]
                : const [
                    Color(0xFFFBFAFF),
                    Color(0xFFF1F0FF),
                    Color(0xFFF7F4FF),
                  ],
          ),
        ),
        child: Stack(
          children: [
            Positioned(
              top: 70,
              left: 0,
              right: 0,
              child: IgnorePointer(
                child: Center(
                  child: Container(
                    width: 340,
                    height: 340,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      gradient: RadialGradient(
                        colors: [
                          accent.withValues(alpha: isDark ? 0.13 : 0.09),
                          accent.withValues(alpha: 0.0),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
            SafeArea(
              child: LayoutBuilder(
                builder: (context, constraints) {
                  final compact = constraints.maxHeight < 650;
                  final avatarSize = compact ? 106.0 : 134.0;
                  return Column(
                    children: [
                      Padding(
                        padding: const EdgeInsets.fromLTRB(22, 10, 12, 0),
                        child: Row(
                          children: [
                            if (showWordmark) _wordmark(isDark),
                            const Spacer(),
                            if (topActions != null) ...topActions!,
                          ],
                        ),
                      ),
                      SizedBox(height: compact ? 10 : 16),
                      Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 24),
                        child: Text(
                          peerName,
                          style: TextStyle(
                            color: textPrimary,
                            fontSize: compact ? 26 : 30,
                            fontWeight: FontWeight.w700,
                            letterSpacing: -0.9,
                            height: 1.15,
                          ),
                          textAlign: TextAlign.center,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      if (peerPhone != null && peerPhone!.isNotEmpty) ...[
                        const SizedBox(height: 6),
                        Text(
                          peerPhone!,
                          style: TextStyle(
                            color: textSecondary,
                            fontSize: 13.5,
                            letterSpacing: 0.1,
                          ),
                        ),
                      ],
                      const SizedBox(height: 14),
                      Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Container(
                            width: 7,
                            height: 7,
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              color: onStatus,
                              boxShadow: [
                                BoxShadow(
                                  color: onStatus.withValues(alpha: 0.45),
                                  blurRadius: 8,
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(width: 8),
                          Flexible(
                            child: Text(
                              statusText,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                color: onStatus,
                                fontSize: 13.5,
                                fontWeight: FontWeight.w600,
                                letterSpacing: 0.1,
                              ),
                            ),
                          ),
                        ],
                      ),
                      if (subStatus != null) ...[
                        const SizedBox(height: 10),
                        subStatus!,
                      ],
                      Expanded(
                        child: Center(
                          child: SingleChildScrollView(
                            physics: const BouncingScrollPhysics(),
                            child: Column(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                SizedBox(height: compact ? 4 : 10),
                                _pulsingAvatar(avatarSize, isDark),
                                if (middleWidget != null) ...[
                                  const SizedBox(height: 26),
                                  middleWidget!,
                                ],
                                const SizedBox(height: 18),
                              ],
                            ),
                          ),
                        ),
                      ),
                      bottomWidget,
                      const SizedBox(height: 10),
                    ],
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }
}
