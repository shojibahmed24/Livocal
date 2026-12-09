import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:livocal/features/auth/domain/auth_service.dart';
import 'package:livocal/shared/ui/livocal_buttons.dart';
import 'package:livocal/shared/utils/app_localizations.dart';
import 'package:livocal/shared/utils/shared_pref.dart';
import 'package:livocal/shared/utils/snackbars.dart';
import 'package:livocal/theme/app_colors.dart';
import 'package:livocal/theme/text_theme.dart';

/// Settings -> Account -> Password.
///
/// If a password already exists the current one is required. Accounts from
/// before the password rollout can set one here without an extra SMS because
/// they are already signed in.
class ChangePasswordScreen extends ConsumerStatefulWidget {
  const ChangePasswordScreen({super.key});

  @override
  ConsumerState<ChangePasswordScreen> createState() =>
      _ChangePasswordScreenState();
}

class _ChangePasswordScreenState extends ConsumerState<ChangePasswordScreen> {
  final _current = TextEditingController();
  final _newPassword = TextEditingController();
  final _confirm = TextEditingController();
  late final bool _hasPassword =
      SharedPref.instance.getBool('otp_has_password') ?? false;
  bool _obscure = true;
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _current.dispose();
    _newPassword.dispose();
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
    final next = _newPassword.text;
    if (!_isStrong(next)) {
      setState(() => _error = AppStrings.tr(ref, 'passwordTooWeak'));
      return;
    }
    if (next != _confirm.text) {
      setState(() => _error = AppStrings.tr(ref, 'passwordMismatch'));
      return;
    }

    setState(() {
      _busy = true;
      _error = null;
    });
    HapticFeedback.lightImpact();

    final auth = ref.read(authControllerProvider);
    final ok = _hasPassword
        ? await auth.changePassword(
            currentPassword: _current.text,
            newPassword: next,
          )
        : await auth.setPassword(next);

    if (!mounted) return;
    setState(() => _busy = false);
    if (!ok) {
      setState(() {
        _error = AppStrings.tr(
          ref,
          _hasPassword ? 'invalidCurrentPassword' : 'passwordSaveFailed',
        );
      });
      return;
    }

    SharedPref.instance.setBool('otp_has_password', true);
    showSnackBar(
      context: context,
      content: AppStrings.tr(ref, 'passwordChanged'),
      type: SnacBarType.info,
    );
    Navigator.of(context).pop(true);
  }

  InputDecoration _decoration(String hint) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return InputDecoration(
      hintText: hint,
      isDense: true,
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

  Widget _field({
    required TextEditingController controller,
    required String hint,
    bool last = false,
  }) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: TextField(
        controller: controller,
        obscureText: _obscure,
        enabled: !_busy,
        textInputAction: last ? TextInputAction.done : TextInputAction.next,
        onSubmitted: last ? (_) => _save() : null,
        cursorColor: AppColors.primary,
        style: TextStyle(
          fontFamily: CustomTextTheme.body,
          fontSize: 15.5,
          color:
              isDark ? AppColors.darkTextPrimary : AppColors.lightTextPrimary,
        ),
        decoration: _decoration(hint),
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
      _hasPassword ? 'changePasswordTitle' : 'createPasswordTitle',
    );

    return Scaffold(
      appBar: AppBar(
        backgroundColor: isDark ? AppColors.darkSurface : AppColors.primary,
        foregroundColor: Colors.white,
        iconTheme: const IconThemeData(color: Colors.white),
        title: Text(title),
        actions: [
          IconButton(
            tooltip: _obscure ? 'Show password' : 'Hide password',
            onPressed: () => setState(() => _obscure = !_obscure),
            icon: Icon(
              _obscure
                  ? Icons.visibility_outlined
                  : Icons.visibility_off_outlined,
            ),
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 20, 20, 28),
        children: [
          Text(
            AppStrings.tr(ref, 'createPasswordSubtitle'),
            style: TextStyle(
              fontFamily: CustomTextTheme.body,
              fontSize: 13.5,
              height: 1.45,
              color: subtitleColor,
            ),
          ),
          const SizedBox(height: 20),
          if (_hasPassword)
            _field(
              controller: _current,
              hint: AppStrings.tr(ref, 'currentPasswordField'),
            ),
          _field(
            controller: _newPassword,
            hint: AppStrings.tr(ref, 'newPasswordField'),
          ),
          _field(
            controller: _confirm,
            hint: AppStrings.tr(ref, 'confirmPasswordField'),
            last: true,
          ),
          const SizedBox(height: 4),
          Row(
            children: [
              Icon(Icons.info_outline_rounded, size: 14, color: subtitleColor),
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
          const SizedBox(height: 20),
          PrimaryButton(
            label: AppStrings.tr(
              ref,
              _hasPassword ? 'updatePassword' : 'savePassword',
            ),
            icon: Icons.lock_outline_rounded,
            loading: _busy,
            onPressed: _busy ? null : _save,
          ),
          const SizedBox(height: 14),
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(Icons.shield_outlined, size: 14, color: subtitleColor),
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
    );
  }
}
