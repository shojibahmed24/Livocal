import 'package:flutter/material.dart';
import 'package:livocal/theme/app_colors.dart';

/// Slim glass pill that summarises the call's language pair and AI/minute
/// state. Tapping opens the call setup sheet.
class CallInfoPill extends StatelessWidget {
  final List<Widget> children;
  final VoidCallback? onTap;
  final IconData? leadingIcon;
  final Color? leadingColor;

  const CallInfoPill({
    super.key,
    required this.children,
    this.onTap,
    this.leadingIcon,
    this.leadingColor,
  });

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final radius = BorderRadius.circular(24);
    final muted =
        isDark ? AppColors.darkTextSecondary : AppColors.lightTextSecondary;

    final content = Container(
      height: 48,
      padding: const EdgeInsets.symmetric(horizontal: 15),
      decoration: BoxDecoration(
        color: isDark
            ? Colors.white.withValues(alpha: 0.055)
            : Colors.white.withValues(alpha: 0.62),
        borderRadius: radius,
        border: Border.all(
          color: isDark
              ? Colors.white.withValues(alpha: 0.10)
              : Colors.white.withValues(alpha: 0.95),
        ),
        boxShadow: isDark
            ? null
            : [
                BoxShadow(
                  color: AppColors.primary.withValues(alpha: 0.10),
                  blurRadius: 28,
                  offset: const Offset(0, 12),
                ),
              ],
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (leadingIcon != null) ...[
            Icon(
              leadingIcon,
              size: 17,
              color: leadingColor ?? AppColors.primary,
            ),
            const SizedBox(width: 9),
          ],
          ...children,
          if (onTap != null) ...[
            const SizedBox(width: 10),
            Icon(Icons.chevron_right_rounded, size: 18, color: muted),
          ],
        ],
      ),
    );

    if (onTap == null) return content;
    return Material(
      color: Colors.transparent,
      child: InkWell(
        borderRadius: radius,
        onTap: onTap,
        child: content,
      ),
    );
  }
}

/// "BN â‡„ EN" in the app's display face.
class CallLangPair extends StatelessWidget {
  final String from;
  final String to;
  final bool isDark;

  const CallLangPair({
    super.key,
    required this.from,
    required this.to,
    required this.isDark,
  });

  static String shortCode(String code) {
    final base = code.split(RegExp(r'[-_]')).first.trim();
    return base.isEmpty ? code.toUpperCase() : base.toUpperCase();
  }

  @override
  Widget build(BuildContext context) {
    final text =
        isDark ? AppColors.darkTextPrimary : AppColors.lightTextPrimary;
    final muted =
        isDark ? AppColors.darkTextSecondary : AppColors.lightTextSecondary;
    final style = TextStyle(
      color: text,
      fontSize: 12,
      fontWeight: FontWeight.w800,
      letterSpacing: 0.7,
    );
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(shortCode(from), style: style),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 6),
          child: Icon(Icons.swap_horiz_rounded, size: 15, color: muted),
        ),
        Text(shortCode(to), style: style),
      ],
    );
  }
}

/// Small muted dot separator used inside the pill.
class CallPillDot extends StatelessWidget {
  final bool isDark;
  const CallPillDot({super.key, required this.isDark});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 8),
      child: Container(
        width: 3,
        height: 3,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          color: (isDark
                  ? AppColors.darkTextSecondary
                  : AppColors.lightTextSecondary)
              .withValues(alpha: 0.6),
        ),
      ),
    );
  }
}

/// Shared secondary line under the identity block, e.g.
/// "Verified Livocal user Â· 15 min left".
class CallMetaLine extends StatelessWidget {
  final List<String> parts;
  const CallMetaLine({super.key, required this.parts});

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final color =
        (isDark ? AppColors.darkTextSecondary : AppColors.lightTextSecondary)
            .withValues(alpha: 0.95);
    final clean = parts.where((p) => p.trim().isNotEmpty).toList();
    if (clean.isEmpty) return const SizedBox.shrink();
    return Text(
      clean.join('  Â·  '),
      textAlign: TextAlign.center,
      maxLines: 1,
      overflow: TextOverflow.ellipsis,
      style: TextStyle(color: color, fontSize: 11.5, letterSpacing: 0.1),
    );
  }
}
