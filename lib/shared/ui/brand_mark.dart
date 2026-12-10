import 'package:flutter/material.dart';
import 'package:livocal/theme/app_colors.dart';
import 'package:livocal/theme/text_theme.dart';

/// The Livocal mark: gradient tile, white L and a live "voice" dot.
///
/// The L and dot are painted from the same normalized geometry as the native
/// splash/launcher artwork, so the mark never drifts between screens.
class BrandMark extends StatelessWidget {
  final double size;
  final bool showDot;

  const BrandMark({super.key, this.size = 42, this.showDot = true});

  @override
  Widget build(BuildContext context) {
    final radius = size * 0.26;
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
      child: CustomPaint(
        painter: _BrandMarkPainter(showDot: showDot),
        size: Size.square(size),
      ),
    );
  }
}

class _BrandMarkPainter extends CustomPainter {
  final bool showDot;

  const _BrandMarkPainter({required this.showDot});

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = Colors.white
      ..isAntiAlias = true;
    final w = size.width;
    final h = size.height;

    // Normalized from the official mark: L + a separated side voice dot.
    final stem = Rect.fromLTWH(
      w * 0.2433,
      h * 0.2700,
      w * 0.1467,
      h * 0.4567,
    );
    final bar = Rect.fromLTWH(
      w * 0.2433,
      h * 0.5800,
      w * 0.3467,
      h * 0.1467,
    );
    canvas.drawRect(stem, paint);
    canvas.drawRect(bar, paint);

    if (showDot) {
      canvas.drawCircle(
        Offset(w * 0.69335, h * 0.68335),
        w * 0.07335,
        paint,
      );
    }
  }

  @override
  bool shouldRepaint(covariant _BrandMarkPainter oldDelegate) =>
      oldDelegate.showDot != showDot;
}

/// The canonical "Li/vocal" wordmark. One widget so app bar, lockup and splash
/// copy cannot drift in font, weight, spacing or colour.
class BrandWordmark extends StatelessWidget {
  final double fontSize;

  const BrandWordmark({super.key, this.fontSize = 26});

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final foreground = isDark ? Colors.white : AppColors.lightTextPrimary;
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

  Widget _wordmark(BuildContext context) =>
      BrandWordmark(fontSize: fontSize);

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

/// Renders a sentence while styling every "Livocal" occurrence as the brand
/// wordmark (Li white/ink + vocal aqua, Manrope ExtraBold, tight kerning).
///
/// Used by headings such as "Welcome to Livocal" so the brand stays identical
/// in every locale, including Bangla.
class BrandNameText extends StatelessWidget {
  final String text;
  final TextStyle? style;
  final TextAlign textAlign;

  const BrandNameText(
    this.text, {
    super.key,
    this.style,
    this.textAlign = TextAlign.start,
  });

  @override
  Widget build(BuildContext context) {
    const brand = 'Livocal';
    final index = text.indexOf(brand);
    if (index < 0) {
      return Text(text, style: style, textAlign: textAlign);
    }

    final base = style ?? DefaultTextStyle.of(context).style;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final foreground = isDark ? Colors.white : AppColors.lightTextPrimary;
    final wordmark = base.copyWith(
      fontFamily: CustomTextTheme.display,
      fontWeight: FontWeight.w800,
      letterSpacing: -0.6,
    );

    return Text.rich(
      TextSpan(
        style: base,
        children: [
          if (index > 0) TextSpan(text: text.substring(0, index)),
          TextSpan(
            children: [
              TextSpan(
                text: 'Li',
                style: wordmark.copyWith(color: foreground),
              ),
              TextSpan(
                text: 'vocal',
                style: wordmark.copyWith(color: AppColors.accent),
              ),
            ],
          ),
          if (index + brand.length < text.length)
            TextSpan(text: text.substring(index + brand.length)),
        ],
      ),
      textAlign: textAlign,
    );
  }
}
