import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:livocal/features/auth/domain/auth_service.dart';
import 'package:livocal/features/auth/views/auth_complete.dart';
import 'package:livocal/shared/models/user.dart';
import 'package:livocal/shared/ui/livocal_app_bar.dart';
import 'package:livocal/shared/ui/livocal_buttons.dart';
import 'package:livocal/shared/ui/livocal_card.dart';
import 'package:livocal/shared/utils/app_localizations.dart';
import 'package:livocal/theme/app_colors.dart';
import 'package:livocal/theme/text_theme.dart';

/// Creates (or resets) the phone-login password.
///
/// Registration always shows this page and it cannot be skipped: a password is
/// what removes the per-login SMS cost. Existing accounts may skip it once, and
/// can set one later from Settings -> Account -> Password.
class CreatePasswordPage extends ConsumerStatefulWidget {
  final User user;
  final bool isReset;
  final bool allowSkip;

  const CreatePasswordPage({
    super.key,
    required this.user,
    this.isReset = false,
    this.allowSkip = false,
  });

  @override
  ConsumerState<CreatePasswordPage> createState() => _CreatePasswordPageState();
}

class _CreatePasswordPageState extends ConsumerState<CreatePasswordPage> {
  final _password = TextEditingController();
  final _confirm = TextEditingController();
  bool _obscure = true;
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _password.dispose();
    _confirm.dispose();
    super.dispose();
  }

  bool _isStrong(String value) {
    return value.length >= 8 &&
        RegExp(r'[A-Za-z]').hasMatch(value) &&
        RegExp(r'[0-9]').hasMatch(value);
  }

  Future<void> _save() async {
    if (_busy) return;
    final password = _password.text;
    final confirm = _confirm.text;

    if (!_isStrong(password)) {
      setState(() => _error = AppStrings.tr(ref, 'passwordTooWeak'));
      return;
    }
    if (password != confirm) {
      setState(() => _error = AppStrings.tr(ref, 'passwordMismatch'));
      return;
    }

    setState(() {
      _busy = true;
      _error = null;
    });
    HapticFeedback.lightImpact();
    final ok = await ref.read(authControllerProvider).setPassword(password);
    if (!mounted) return;
    if (!ok) {
      setState(() {
        _busy = false;
        _error = AppStrings.tr(ref, 'passwordSaveFailed');
      });
      return;
    }
    _finish();
  }

  void _finish() {
    Navigator.of(context).pushAndRemoveUntil(
      MaterialPageRoute(
        builder: (_) => AuthCompletePage(user: widget.user),
      ),
      (route) => false,
    );
  }

  InputDecoration _decoration(String hint, {Widget? suffix}) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return InputDecoration(
      hintText: hint,
      isDense: true,
      suffixIcon: suffix,
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 15),
      filled: true,
      fillColor: isDark
          ? Colors.white.withValues(alpha: 0.05)
          : AppColors.lightSurfaceContainer,
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: BorderSide.none,
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: BorderSide(
          color: isDark
              ? Colors.white.withValues(alpha: 0.08)
              : AppColors.lightDivider,
        ),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: const BorderSide(color: AppColors.primary, width: 1.4),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final subtitleColor =
        isDark ? AppColors.darkTextSecondary : AppColors.lightTextSecondary;
    final title = AppStrings.tr(
      ref,
      widget.isReset ? 'resetPasswordTitle' : 'createPasswordTitle',
    );

    return PopScope(
      canPop: widget.allowSkip,
      child: Scaffold(
        backgroundColor:
            isDark ? AppColors.darkBackground : AppColors.lightBackground,
        body: DecoratedBox(
          decoration: BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: isDark
                  ? const [Color(0xFF0E1526), AppColors.darkBackground]
                  : [
                      AppColors.primary.withValues(alpha: 0.10),
                      AppColors.accent.withValues(alpha: 0.06),
                      AppColors.lightBackground,
                    ],
            ),
          ),
          child: SafeArea(
            child: SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(20, 20, 20, 28),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const LivocalWordmark(fontSize: 23, showAiPill: false),
                  const SizedBox(height: 32),
                  Text(
                    title,
                    style: TextStyle(
                      fontFamily: CustomTextTheme.display,
                      fontSize: 26,
                      fontWeight: FontWeight.w700,
                      letterSpacing: -0.5,
                      height: 1.2,
                      color: isDark
                          ? AppColors.darkTextPrimary
                          : AppColors.lightTextPrimary,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    AppStrings.tr(ref, 'createPasswordSubtitle'),
                    style: TextStyle(
                      fontFamily: CustomTextTheme.body,
                      fontSize: 14,
                      height: 1.45,
                      color: subtitleColor,
                    ),
                  ),
                  const SizedBox(height: 22),
                  LivocalCard(
                    elevated: true,
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        TextField(
                          controller: _password,
                          obscureText: _obscure,
                          enabled: !_busy,
                          autofocus: true,
                          textInputAction: TextInputAction.next,
                          cursorColor: AppColors.primary,
                          style: TextStyle(
                            fontFamily: CustomTextTheme.body,
                            fontSize: 15.5,
                            color: isDark
                                ? AppColors.darkTextPrimary
                                : AppColors.lightTextPrimary,
                          ),
                          decoration: _decoration(
                            AppStrings.tr(ref, 'newPasswordField'),
                            suffix: IconButton(
                              onPressed: () =>
                                  setState(() => _obscure = !_obscure),
                              icon: Icon(
                                _obscure
                                    ? Icons.visibility_outlined
                                    : Icons.visibility_off_outlined,
                                size: 20,
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(height: 12),
                        TextField(
                          controller: _confirm,
                          obscureText: _obscure,
                          enabled: !_busy,
                          textInputAction: TextInputAction.done,
                          onSubmitted: (_) => _save(),
                          cursorColor: AppColors.primary,
                          style: TextStyle(
                            fontFamily: CustomTextTheme.body,
                            fontSize: 15.5,
                            color: isDark
                                ? AppColors.darkTextPrimary
                                : AppColors.lightTextPrimary,
                          ),
                          decoration: _decoration(
                            AppStrings.tr(ref, 'confirmPasswordField'),
                          ),
                        ),
                        const SizedBox(height: 12),
                        Row(
                          children: [
                            Icon(Icons.info_outline_rounded,
                                size: 14, color: subtitleColor),
                            const SizedBox(width: 6),
                            Expanded(
                              child: Text(
                                AppStrings.tr(ref, 'passwordRules'),
                                style: TextStyle(
                                  fontFamily: CustomTextTheme.body,
                                  fontSize: 11.5,
                                  color: subtitleColor,
                                ),
                              ),
                            ),
                          ],
                        ),
                        if (_error != null) ...[
                          const SizedBox(height: 12),
                          Text(
                            _error!,
                            style: const TextStyle(
                              color: AppColors.error,
                              fontSize: 12.5,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                  const SizedBox(height: 24),
                  PrimaryButton(
                    label: AppStrings.tr(ref, 'savePassword'),
                    icon: Icons.lock_outline_rounded,
                    loading: _busy,
                    onPressed: _busy ? null : _save,
                  ),
                  if (widget.allowSkip) ...[
                    const SizedBox(height: 10),
                    Center(
                      child: TextButton(
                        onPressed: _busy ? null : _finish,
                        child: Text(
                          AppStrings.tr(ref, 'notNow'),
                          style: TextStyle(color: subtitleColor),
                        ),
                      ),
                    ),
                  ],
                  const SizedBox(height: 18),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(Icons.shield_outlined,
                          size: 14, color: subtitleColor),
                      const SizedBox(width: 6),
                      Flexible(
                        child: Text(
                          AppStrings.tr(ref, 'passwordSecurityNote'),
                          textAlign: TextAlign.center,
                          style: TextStyle(
                            fontFamily: CustomTextTheme.body,
                            fontSize: 11,
                            color: subtitleColor,
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
