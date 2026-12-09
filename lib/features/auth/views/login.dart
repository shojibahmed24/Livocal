import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'package:livocal/features/auth/controllers/login_controller.dart';
import 'package:livocal/shared/ui/livocal_app_bar.dart';
import 'package:livocal/shared/ui/livocal_buttons.dart';
import 'package:livocal/shared/ui/livocal_card.dart';
import 'package:livocal/shared/utils/app_localizations.dart';
import 'package:livocal/shared/utils/shared_pref.dart';
import 'package:livocal/theme/app_colors.dart';
import 'package:livocal/theme/text_theme.dart';

class LoginPage extends ConsumerStatefulWidget {
  const LoginPage({super.key});

  @override
  ConsumerState<LoginPage> createState() => _LoginPageState();
}

class _LoginPageState extends ConsumerState<LoginPage> {
  bool gotKeyboardHeight = false;
  late bool _usePassword =
      SharedPref.instance.getBool('otp_has_password') ?? false;
  bool _obscurePassword = true;

  @override
  void initState() {
    ref.read(loginControllerProvider.notifier).init(() async {
      if (gotKeyboardHeight) return;

      double keyboardSize = MediaQuery.of(context).viewInsets.bottom;

      SharedPref.instance.setDouble('keyboardHeight', keyboardSize);

      if (keyboardSize < 300) return;
      gotKeyboardHeight = true;
    });
    super.initState();
  }

  InputDecoration _fieldDecoration({
    required bool isDark,
    String? hint,
    String? prefix,
    Widget? suffix,
  }) {
    return InputDecoration(
      hintText: hint,
      prefixText: prefix,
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

  Widget _modeToggle(bool isDark) {
    final secondary =
        isDark ? AppColors.darkTextSecondary : AppColors.lightTextSecondary;
    Widget tab({
      required String label,
      required bool selected,
      required VoidCallback onTap,
    }) {
      return Expanded(
        child: GestureDetector(
          onTap: onTap,
          behavior: HitTestBehavior.opaque,
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 200),
            curve: Curves.easeOut,
            padding: const EdgeInsets.symmetric(vertical: 11),
            decoration: BoxDecoration(
              color: selected ? AppColors.primary : Colors.transparent,
              borderRadius: BorderRadius.circular(11),
              boxShadow: selected
                  ? [
                      BoxShadow(
                        color: AppColors.primary.withValues(alpha: 0.30),
                        blurRadius: 14,
                        offset: const Offset(0, 5),
                      ),
                    ]
                  : null,
            ),
            alignment: Alignment.center,
            child: Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontFamily: CustomTextTheme.body,
                fontSize: 12.5,
                fontWeight: FontWeight.w700,
                color: selected ? Colors.white : secondary,
              ),
            ),
          ),
        ),
      );
    }

    return Container(
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(
        color: isDark
            ? Colors.white.withValues(alpha: 0.05)
            : AppColors.lightSurfaceContainer,
        borderRadius: BorderRadius.circular(15),
        border: Border.all(
          color: isDark
              ? Colors.white.withValues(alpha: 0.08)
              : AppColors.lightDivider,
        ),
      ),
      child: Row(
        children: [
          tab(
            label: AppStrings.tr(ref, 'loginWithPassword'),
            selected: _usePassword,
            onTap: () => setState(() => _usePassword = true),
          ),
          const SizedBox(width: 4),
          tab(
            label: AppStrings.tr(ref, 'loginWithSms'),
            selected: !_usePassword,
            onTap: () => setState(() => _usePassword = false),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final selectedCountry = ref.watch(loginControllerProvider);
    final controller = ref.read(loginControllerProvider.notifier);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final subtitleColor =
        isDark ? AppColors.darkTextSecondary : AppColors.lightTextSecondary;
    final textPrimary =
        isDark ? AppColors.darkTextPrimary : AppColors.lightTextPrimary;

    return Scaffold(
      appBar: livocalAppBar(context),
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
                  AppStrings.tr(ref, 'enterPhoneNumber'),
                  style: TextStyle(
                    fontFamily: CustomTextTheme.display,
                    fontSize: 26,
                    fontWeight: FontWeight.w700,
                    letterSpacing: -0.5,
                    height: 1.2,
                    color: textPrimary,
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  _usePassword
                      ? AppStrings.tr(ref, 'passwordLoginSubtitle')
                      : 'Livocal will need to verify your phone number.',
                  style: TextStyle(
                    fontFamily: CustomTextTheme.body,
                    fontSize: 14,
                    height: 1.45,
                    color: subtitleColor,
                  ),
                ),
                const SizedBox(height: 20),
                _modeToggle(isDark),
                const SizedBox(height: 18),
                LivocalCard(
                  elevated: true,
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      InkWell(
                        borderRadius: BorderRadius.circular(12),
                        onTap: () => controller.showCountryPage(context),
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 14,
                            vertical: 13,
                          ),
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(12),
                            color: isDark
                                ? Colors.white.withValues(alpha: 0.05)
                                : AppColors.lightSurfaceContainer,
                            border: Border.all(
                              color: isDark
                                  ? Colors.white.withValues(alpha: 0.08)
                                  : AppColors.lightDivider,
                            ),
                          ),
                          child: Row(
                            children: [
                              Text(
                                selectedCountry.flagEmoji,
                                style: const TextStyle(fontSize: 18),
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Text(
                                  selectedCountry.displayNameNoCountryCode,
                                  style: TextStyle(
                                    fontFamily: CustomTextTheme.body,
                                    fontSize: 14.5,
                                    fontWeight: FontWeight.w600,
                                    color: textPrimary,
                                  ),
                                ),
                              ),
                              Icon(
                                Icons.expand_more_rounded,
                                color: subtitleColor,
                              ),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(height: 12),
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          SizedBox(
                            width: 94,
                            child: TextField(
                              onChanged: (value) =>
                                  controller.onPhoneCodeChanged(value),
                              keyboardType: TextInputType.phone,
                              textAlign: TextAlign.center,
                              cursorColor: AppColors.primary,
                              style: TextStyle(
                                fontFamily: CustomTextTheme.body,
                                fontSize: 15,
                                fontWeight: FontWeight.w600,
                                color: textPrimary,
                              ),
                              controller: controller.phoneCodeController,
                              decoration: _fieldDecoration(
                                  isDark: isDark, prefix: '+ '),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: TextField(
                              autofocus: !_usePassword,
                              keyboardType: TextInputType.phone,
                              cursorColor: AppColors.primary,
                              style: TextStyle(
                                fontFamily: CustomTextTheme.body,
                                fontSize: 15.5,
                                letterSpacing: 0.6,
                                color: textPrimary,
                              ),
                              controller: controller.phoneNumberController,
                              decoration: _fieldDecoration(
                                isDark: isDark,
                                hint: 'Phone number',
                              ),
                            ),
                          ),
                        ],
                      ),
                      if (_usePassword) ...[
                        const SizedBox(height: 12),
                        TextField(
                          controller: controller.passwordController,
                          obscureText: _obscurePassword,
                          autofocus: true,
                          textInputAction: TextInputAction.done,
                          onSubmitted: (_) =>
                              controller.onPasswordLoginPressed(context),
                          cursorColor: AppColors.primary,
                          style: TextStyle(
                            fontFamily: CustomTextTheme.body,
                            fontSize: 15.5,
                            color: textPrimary,
                          ),
                          decoration: _fieldDecoration(
                            isDark: isDark,
                            hint: AppStrings.tr(ref, 'passwordField'),
                            suffix: IconButton(
                              onPressed: () => setState(
                                  () => _obscurePassword = !_obscurePassword),
                              icon: Icon(
                                _obscurePassword
                                    ? Icons.visibility_outlined
                                    : Icons.visibility_off_outlined,
                                size: 20,
                              ),
                            ),
                          ),
                        ),
                        Align(
                          alignment: Alignment.centerRight,
                          child: TextButton(
                            onPressed: () =>
                                controller.onForgotPasswordPressed(context),
                            style: TextButton.styleFrom(
                              padding: const EdgeInsets.symmetric(
                                  horizontal: 4, vertical: 6),
                              minimumSize: const Size(0, 32),
                            ),
                            child: Text(
                              AppStrings.tr(ref, 'forgotPassword'),
                              style: TextStyle(
                                fontFamily: CustomTextTheme.body,
                                fontSize: 12.5,
                                fontWeight: FontWeight.w600,
                                color: AppColors.primary,
                              ),
                            ),
                          ),
                        ),
                      ] else ...[
                        const SizedBox(height: 12),
                        Row(
                          children: [
                            Icon(
                              Icons.info_outline_rounded,
                              size: 14,
                              color: subtitleColor,
                            ),
                            const SizedBox(width: 6),
                            Expanded(
                              child: Text(
                                AppStrings.tr(ref, 'carrierCharges'),
                                style: TextStyle(
                                  fontFamily: CustomTextTheme.body,
                                  fontSize: 11.5,
                                  color: subtitleColor,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ],
                  ),
                ),
                const SizedBox(height: 24),
                PrimaryButton(
                  label: AppStrings.tr(
                    ref,
                    _usePassword ? 'loginBtn' : 'next',
                  ),
                  icon: _usePassword
                      ? Icons.login_rounded
                      : Icons.arrow_forward_rounded,
                  onPressed: () {
                    if (_usePassword) {
                      controller.onPasswordLoginPressed(context);
                    } else {
                      controller.onNextBtnPressed(context);
                    }
                  },
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
