import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:livocal/shared/ui/brand_mark.dart';
import 'package:livocal/shared/utils/app_localizations.dart';
import 'package:livocal/theme/app_colors.dart';

/// Branded first frame shown while the auth stream and local prefs settle.
///
/// Android 12+ system splash screens cannot render text, so the "Livocal"
/// wordmark and tagline live here instead.
class BrandSplash extends ConsumerWidget {
  const BrandSplash({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final accent = isDark ? AppColors.accent : AppColors.primary;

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
        child: SafeArea(
          child: Column(
            children: [
              const Spacer(flex: 5),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 28),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 420),
                  child: BrandLockup(
                    fontSize: 31,
                    vertical: true,
                    showTagline: true,
                    tagline: AppStrings.tr(ref, 'heroSubtitle'),
                  ),
                ),
              ),
              const Spacer(flex: 4),
              SizedBox(
                width: 96,
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(2),
                  child: LinearProgressIndicator(
                    minHeight: 2.5,
                    backgroundColor: accent.withValues(alpha: 0.12),
                    valueColor: AlwaysStoppedAnimation<Color>(accent),
                  ),
                ),
              ),
              const SizedBox(height: 44),
            ],
          ),
        ),
      ),
    );
  }
}

/// Shows [BrandSplash] for a beat, then the real app.
class StartupSplash extends StatefulWidget {
  final Widget child;
  final Duration duration;

  const StartupSplash({
    super.key,
    required this.child,
    this.duration = const Duration(milliseconds: 850),
  });

  @override
  State<StartupSplash> createState() => _StartupSplashState();
}

class _StartupSplashState extends State<StartupSplash> {
  bool _done = false;
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _timer = Timer(widget.duration, () {
      if (mounted) setState(() => _done = true);
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedSwitcher(
      duration: const Duration(milliseconds: 320),
      child: _done
          ? KeyedSubtree(key: const ValueKey('app'), child: widget.child)
          : const BrandSplash(key: ValueKey('splash')),
    );
  }
}
