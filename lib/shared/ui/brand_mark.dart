import 'package:flutter/material.dart';
import 'package:livocal/theme/app_colors.dart';
import 'package:livocal/theme/text_theme.dart';

/// The Livocal mark: gradient tile, white L and a live "voice" dot.
///
/// One mark is used by the app bar wordmark, the splash, the welcome hero and
/// the post-OTP screen so the brand never drifts between screens.
class BrandMark extends StatelessWidget {
  final double size;
  final bool showDot;

  const BrandMark({super.key, this.size = 42, this.showDot = true});

  @override
  Widget build(BuildContext context) {
    final radius = size * 0.28;
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        gradient: AppColors.brandGradient,
        borderRadius: BorderRadius.circular(radius),
        boxShadow: [
          BoxShadow(
            color: AppColors.primary.withValues(alpha: 0.30),
            blurRadius: size * 0.45,
            offset: Offset(0, size * 0.12),
          ),
        ],
      ),
      child: Stack(
        alignment: Alignment.center,
        children: [
          Text(
            'L',
            style: TextStyle(
              fontFamily: CustomTextTheme.display,
              fontSize: size * 0.58,
              fontWeight: FontWeight.w800,
              color: Colors.white,
              height: 1,
            ),
          ),
          if (showDot)
            Positioned(
              right: size * 0.17,
              bottom: size * 0.15,
              child: Container(
                width: size * 0.15,
                height: size * 0.15,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: Colors.white,
                  boxShadow: [
                    BoxShadow(
                      color: Colors.white.withValues(alpha: 0.75),
                      blurRadius: size * 0.12,
                    ),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// Mark + "Li/vocal" wordmark, optionally with the product tagline.
class BrandLockup extends StatelessWidget {
  final double fontSize;
  final bool showTagline;
  final bool vertical;
  final String? tagline;
  final Color? taglineColor;

  const BrandLockup({
    super.key,
    this.fontSize = 26,
    this.showTagline = false,
    this.vertical = false,
    this.tagline,
    this.taglineColor,
  });

  Widget _wordmark(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final foreground =
        isDark ? AppColors.darkTextPrimary : AppColors.lightTextPrimary;
    return Text.rich(
      TextSpan(
        style: TextStyle(
          fontFamily: CustomTextTheme.display,
          fontSize: fontSize,
          fontWeight: FontWeight.w800,
          letterSpacing: -0.6,
        ),
        children: [
          TextSpan(text: 'Li', style: TextStyle(color: foreground)),
          const TextSpan(
            text: 'vocal',
            style: TextStyle(color: AppColors.accent),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final mark = BrandMark(size: fontSize * 1.5);
    final words = _wordmark(context);
    final taglineText = tagline;
    final taglineWidget = taglineText == null
        ? null
        : Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Text(
              taglineText,
              textAlign: vertical ? TextAlign.center : TextAlign.start,
              style: TextStyle(
                fontFamily: CustomTextTheme.body,
                fontSize: 12.5,
                height: 1.4,
                color: taglineColor ??
                    (Theme.of(context).brightness == Brightness.dark
                        ? AppColors.darkTextSecondary
                        : AppColors.lightTextSecondary),
              ),
            ),
          );

    if (vertical) {
      return Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          mark,
          const SizedBox(height: 18),
          words,
          if (taglineWidget != null) taglineWidget,
        ],
      );
    }

    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        mark,
        const SizedBox(width: 10),
        Flexible(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              words,
              if (taglineWidget != null) taglineWidget,
            ],
          ),
        ),
      ],
    );
  }
}
