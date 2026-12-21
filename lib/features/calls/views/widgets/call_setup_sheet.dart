import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:livocal/features/calls/controllers/call_controller.dart';
import 'package:livocal/features/calls/models/call_language.dart';
import 'package:livocal/features/calls/services/translation_capabilities.dart';
import 'package:livocal/features/calls/views/widgets/language_picker_sheet.dart';
import 'package:livocal/shared/repositories/wallet_repository.dart';
import 'package:livocal/shared/utils/abc.dart';
import 'package:livocal/shared/utils/app_localizations.dart';
import 'package:livocal/theme/app_colors.dart';
import 'package:livocal/theme/app_tokens.dart';

/// Opens the calm "Call setup" sheet: AI interpreter toggle, language pair and
/// minutes. Incoming calls are editable; outgoing calls are locked because the
/// session already started.
Future<void> showCallSetupSheet(
  BuildContext context, {
  required bool interactive,
  bool? translationInteractive,
  required bool initialTranslationEnabled,
  required ValueChanged<bool> onTranslationChanged,
}) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    builder: (_) => CallSetupSheet(
      interactive: interactive,
      translationInteractive: translationInteractive ?? interactive,
      initialTranslationEnabled: initialTranslationEnabled,
      onTranslationChanged: onTranslationChanged,
    ),
  );
}

class CallSetupSheet extends ConsumerStatefulWidget {
  final bool interactive;
  final bool translationInteractive;
  final bool initialTranslationEnabled;
  final ValueChanged<bool> onTranslationChanged;

  const CallSetupSheet({
    super.key,
    required this.interactive,
    bool? translationInteractive,
    required this.initialTranslationEnabled,
    required this.onTranslationChanged,
  }) : translationInteractive = translationInteractive ?? interactive;

  @override
  ConsumerState<CallSetupSheet> createState() => _CallSetupSheetState();
}

class _CallSetupSheetState extends ConsumerState<CallSetupSheet> {
  late bool _translation;

  @override
  void initState() {
    super.initState();
    _translation = widget.initialTranslationEnabled;
  }

  void _setTranslation(bool value) {
    setState(() => _translation = value);
    widget.onTranslationChanged(value);
  }

  Future<void> _pickLanguage({required bool peer}) async {
    if (!widget.interactive) return;
    final state = ref.read(callControllerProvider);
    final session = state.activeSession;
    final current = peer
        ? (session?.peerLanguage ?? state.peerLanguage)
        : (session?.myLanguage ?? state.myLanguage);
    final unsupportedCodes = CallLanguageRegistry.allLanguages
        .where(
          (lang) => !TranslationCapabilities.instance.supports(lang.code),
        )
        .map((lang) => lang.code)
        .toSet();
    final picked = await showUniversalLanguagePicker(
      context,
      title: AppStrings.tr(ref, peer ? 'callerLanguage' : 'yourLanguage'),
      selectedCode: current.code,
      languages: CallLanguageRegistry.allLanguages,
      unsupportedCodes: unsupportedCodes,
    );
    if (picked == null || !mounted) return;
    final controller = ref.read(callControllerProvider.notifier);
    if (peer) {
      await controller.setPeerLanguage(picked.code);
    } else {
      await controller.setMyLanguage(picked.code);
    }
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final bg = isDark ? AppColors.darkSurface : Colors.white;
    final textPrimary =
        isDark ? AppColors.darkTextPrimary : AppColors.lightTextPrimary;
    final textSecondary =
        isDark ? AppColors.darkTextSecondary : AppColors.lightTextSecondary;
    final cardColor = isDark
        ? Colors.white.withValues(alpha: 0.04)
        : AppColors.lightSurfaceContainer;
    final cardBorder =
        isDark ? Colors.white.withValues(alpha: 0.08) : Colors.transparent;

    final state = ref.watch(callControllerProvider);
    final session = state.activeSession;
    final myLang = session?.myLanguage ?? state.myLanguage;
    final peerLang = session?.peerLanguage ?? state.peerLanguage;
    final self = getCurrentUser();
    final wallet =
        self == null ? null : ref.watch(walletStreamProvider(self.id));
    final minutes = wallet?.when(
      data: (w) => w.effectiveRemainingMinutes,
      loading: () => null,
      error: (_, __) => null,
    );

    return Container(
      decoration: BoxDecoration(
        color: bg,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(28)),
      ),
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 10, 20, 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                width: 40,
                height: 4,
                decoration: BoxDecoration(
                  color: textSecondary.withValues(alpha: 0.35),
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
              const SizedBox(height: 16),
              Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          AppStrings.tr(ref, 'callSetup'),
                          style: TextStyle(
                            color: textPrimary,
                            fontFamily: 'Manrope',
                            fontSize: 20,
                            fontWeight: FontWeight.w700,
                            letterSpacing: -0.4,
                          ),
                        ),
                        const SizedBox(height: 3),
                        Text(
                          AppStrings.tr(ref, 'callSetupHint'),
                          style:
                              TextStyle(color: textSecondary, fontSize: 12.5),
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    tooltip: AppStrings.tr(ref, 'close'),
                    onPressed: () => Navigator.of(context).pop(),
                    icon: Icon(Icons.close_rounded, color: textSecondary),
                  ),
                ],
              ),
              const SizedBox(height: 14),
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: cardColor,
                  borderRadius: BorderRadius.circular(AppRadius.radiusLg),
                  border: Border.all(color: cardBorder),
                ),
                child: Row(
                  children: [
                    Container(
                      width: 40,
                      height: 40,
                      decoration: BoxDecoration(
                        color: AppColors.primary.withValues(alpha: 0.12),
                        borderRadius: BorderRadius.circular(13),
                      ),
                      child: const Icon(
                        Icons.translate_rounded,
                        size: 20,
                        color: AppColors.primary,
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            AppStrings.tr(ref, 'aiInterpreter'),
                            style: TextStyle(
                              color: textPrimary,
                              fontSize: 13.5,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            AppStrings.tr(ref, 'aiRealtimeTranslation'),
                            style:
                                TextStyle(color: textSecondary, fontSize: 11.5),
                          ),
                        ],
                      ),
                    ),
                    Switch(
                      value: _translation,
                      activeTrackColor: AppColors.primary,
                      onChanged: widget.translationInteractive
                          ? _setTranslation
                          : null,
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 10),
              Container(
                decoration: BoxDecoration(
                  color: cardColor,
                  borderRadius: BorderRadius.circular(AppRadius.radiusLg),
                  border: Border.all(color: cardBorder),
                ),
                child: Column(
                  children: [
                    _LanguageRow(
                      label: AppStrings.tr(ref, 'callerSpeaks'),
                      lang: peerLang,
                      isDark: isDark,
                      interactive: widget.interactive,
                      onTap: () => _pickLanguage(peer: true),
                    ),
                    Divider(
                      height: 1,
                      color: textSecondary.withValues(alpha: 0.14),
                      indent: 14,
                      endIndent: 14,
                    ),
                    _LanguageRow(
                      label: AppStrings.tr(ref, 'youHearSpeak'),
                      lang: myLang,
                      isDark: isDark,
                      interactive: widget.interactive,
                      onTap: () => _pickLanguage(peer: false),
                    ),
                  ],
                ),
              ),
              if (!widget.interactive && !widget.translationInteractive) ...[
                const SizedBox(height: 10),
                Row(
                  children: [
                    Icon(Icons.lock_outline_rounded,
                        size: 14, color: textSecondary),
                    const SizedBox(width: 6),
                    Expanded(
                      child: Text(
                        AppStrings.tr(ref, 'callConfigLocked'),
                        style: TextStyle(color: textSecondary, fontSize: 11.5),
                      ),
                    ),
                  ],
                ),
              ],
              if (_translation) ...[
                const SizedBox(height: 10),
                Row(
                  children: [
                    Icon(Icons.info_outline_rounded,
                        size: 14, color: textSecondary),
                    const SizedBox(width: 6),
                    Expanded(
                      child: Text(
                        AppStrings.tr(ref, 'aiUsesMinutes'),
                        style: TextStyle(color: textSecondary, fontSize: 11.5),
                      ),
                    ),
                  ],
                ),
              ],
              const SizedBox(height: 16),
              Wrap(
                alignment: WrapAlignment.center,
                spacing: 16,
                runSpacing: 6,
                children: [
                  _MetaItem(
                    icon: Icons.verified_user_outlined,
                    label: AppStrings.tr(ref, 'verifiedLivocalUser'),
                    color: AppColors.accent,
                  ),
                  if (minutes != null)
                    _MetaItem(
                      icon: Icons.timer_outlined,
                      label: AppStrings.tr(
                        ref,
                        'minutesLeft',
                        args: {'minutes': '$minutes'},
                      ),
                      color: AppColors.primary,
                    ),
                ],
              ),
              const SizedBox(height: 18),
              SizedBox(
                width: double.infinity,
                height: 52,
                child: FilledButton(
                  onPressed: () => Navigator.of(context).pop(),
                  style: FilledButton.styleFrom(
                    backgroundColor: AppColors.primary,
                    foregroundColor: Colors.white,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(AppRadius.radiusLg),
                    ),
                  ),
                  child: Text(
                    AppStrings.tr(ref, 'done'),
                    style: const TextStyle(
                      fontSize: 14.5,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _LanguageRow extends StatelessWidget {
  final String label;
  final CallLanguage lang;
  final bool isDark;
  final bool interactive;
  final VoidCallback onTap;

  const _LanguageRow({
    required this.label,
    required this.lang,
    required this.isDark,
    required this.interactive,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final textPrimary =
        isDark ? AppColors.darkTextPrimary : AppColors.lightTextPrimary;
    final textSecondary =
        isDark ? AppColors.darkTextSecondary : AppColors.lightTextSecondary;

    return InkWell(
      onTap: interactive ? onTap : null,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
        child: Row(
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    label,
                    style: TextStyle(color: textSecondary, fontSize: 11),
                  ),
                  const SizedBox(height: 3),
                  Text(
                    '${lang.flagEmoji}  ${lang.nativeName}',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      color: textPrimary,
                      fontSize: 13.5,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ],
              ),
            ),
            if (interactive)
              Icon(Icons.chevron_right_rounded, size: 20, color: textSecondary),
          ],
        ),
      ),
    );
  }
}

class _MetaItem extends StatelessWidget {
  final IconData icon;
  final String label;
  final Color color;

  const _MetaItem({
    required this.icon,
    required this.label,
    required this.color,
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: 14, color: color),
        const SizedBox(width: 5),
        Text(
          label,
          style: TextStyle(
            color: color,
            fontSize: 11.5,
            fontWeight: FontWeight.w600,
          ),
        ),
      ],
    );
  }
}
