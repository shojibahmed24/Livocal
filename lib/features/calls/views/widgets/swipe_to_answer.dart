import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:livocal/theme/app_colors.dart';

/// One primary incoming action: a calm slide-to-answer track.
///
/// The thumb answers on tap as an accessibility/shortcut fallback; the old
/// standalone "Tap to Answer" pill is intentionally gone to keep a single
/// primary affordance on screen.
class SwipeToAnswer extends StatefulWidget {
  final VoidCallback onAnswer;
  final String label;

  const SwipeToAnswer({
    super.key,
    required this.onAnswer,
    this.label = 'Slide to answer',
  });

  @override
  State<SwipeToAnswer> createState() => _SwipeToAnswerState();
}

class _SwipeToAnswerState extends State<SwipeToAnswer> {
  double _drag = 0;
  bool _confirmed = false;

  void _update(DragUpdateDetails details, double maxDrag) {
    if (_confirmed) return;
    setState(() => _drag = (_drag + details.delta.dx).clamp(0.0, maxDrag));
  }

  void _end(DragEndDetails details, double maxDrag) {
    if (_confirmed) return;
    if (_drag >= maxDrag * 0.55) {
      _answer();
    } else {
      setState(() => _drag = 0);
    }
  }

  void _answer() {
    if (_confirmed) return;
    setState(() {
      _confirmed = true;
      _drag = 1;
    });
    HapticFeedback.heavyImpact();
    widget.onAnswer();
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final accent = isDark ? AppColors.accent : AppColors.primary;
    const height = 60.0;
    const thumb = 52.0;
    const pad = 4.0;

    return Semantics(
      button: true,
      label: widget.label,
      child: LayoutBuilder(
        builder: (context, constraints) {
          final maxDrag = constraints.maxWidth - thumb - pad * 2;
          final progress =
              (maxDrag <= 0 ? 0.0 : _drag / maxDrag).clamp(0.0, 1.0);

          return GestureDetector(
            onHorizontalDragUpdate: (d) => _update(d, maxDrag),
            onHorizontalDragEnd: (d) => _end(d, maxDrag),
            child: Container(
              height: height,
              decoration: BoxDecoration(
                color: isDark
                    ? Colors.white.withValues(alpha: 0.055)
                    : Colors.white.withValues(alpha: 0.60),
                borderRadius: BorderRadius.circular(height / 2),
                border: Border.all(
                  color: isDark
                      ? Colors.white.withValues(alpha: 0.10)
                      : Colors.white.withValues(alpha: 0.95),
                  width: 1,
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
              child: Stack(
                alignment: Alignment.centerLeft,
                children: [
                  Center(
                    child: Padding(
                      padding: const EdgeInsets.only(left: 64, right: 4),
                      child: Opacity(
                        opacity: (1 - progress * 0.85).clamp(0.0, 1.0),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Flexible(
                              child: Text(
                                widget.label,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(
                                  color: isDark
                                      ? Colors.white.withValues(alpha: 0.78)
                                      : AppColors.lightTextSecondary,
                                  fontSize: 13,
                                  fontWeight: FontWeight.w600,
                                  letterSpacing: 0.2,
                                ),
                              ),
                            ),
                            const SizedBox(width: 6),
                            Icon(
                              Icons.chevron_right_rounded,
                              size: 18,
                              color: accent.withValues(alpha: 0.7),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                  Positioned(
                    left: pad + (_confirmed ? maxDrag : _drag),
                    child: GestureDetector(
                      onTap: _answer,
                      onHorizontalDragUpdate: (d) => _update(d, maxDrag),
                      onHorizontalDragEnd: (d) => _end(d, maxDrag),
                      child: Container(
                        width: thumb,
                        height: thumb,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          gradient: const LinearGradient(
                            begin: Alignment.topLeft,
                            end: Alignment.bottomRight,
                            colors: [AppColors.primaryLight, AppColors.primary],
                          ),
                          boxShadow: [
                            BoxShadow(
                              color: AppColors.primary.withValues(alpha: 0.45),
                              blurRadius: 18,
                              offset: const Offset(0, 6),
                            ),
                          ],
                        ),
                        child: const Icon(
                          Icons.call_rounded,
                          color: Colors.white,
                          size: 25,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }
}
