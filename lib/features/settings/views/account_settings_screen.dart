import 'dart:io';
import 'package:firebase_auth/firebase_auth.dart' hide User;
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart' as http;
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';
import 'package:livocal/features/auth/domain/auth_service.dart';
import 'package:livocal/features/calls/models/call_language.dart';
import 'package:livocal/features/calls/repositories/call_repository.dart';
import 'package:livocal/features/calls/services/translation_capabilities.dart';
import 'package:livocal/features/calls/views/widgets/language_picker_sheet.dart';
import 'package:livocal/features/settings/views/change_number_screen.dart';
import 'package:livocal/features/settings/views/change_password_screen.dart';
import 'package:livocal/features/settings/views/two_factor_settings_screen.dart';
import 'package:livocal/shared/constants/app_config.dart';
import 'package:livocal/shared/services/app_check_service.dart';
import 'package:livocal/shared/models/user.dart';
import 'package:livocal/shared/utils/app_dialog.dart';
import 'package:livocal/shared/utils/app_localizations.dart';
import 'package:livocal/shared/utils/secure_pin_service.dart';
import 'package:livocal/shared/utils/shared_pref.dart';
import 'package:livocal/shared/utils/snackbars.dart';
import 'package:livocal/shared/widgets/settings_group.dart';
import 'package:livocal/shared/widgets/settings_row.dart';
import 'package:livocal/theme/app_colors.dart';

class AccountSettingsScreen extends ConsumerStatefulWidget {
  final User user;
  const AccountSettingsScreen({super.key, required this.user});

  @override
  ConsumerState<AccountSettingsScreen> createState() =>
      _AccountSettingsScreenState();
}

class _AccountSettingsScreenState extends ConsumerState<AccountSettingsScreen> {
  bool _twoStepEnabled = false;
  final _deletePassword = TextEditingController();

  @override
  void dispose() {
    _deletePassword.dispose();
    super.dispose();
  }

  @override
  void initState() {
    super.initState();
    _checkTwoStepStatus();
  }

  Future<void> _checkTwoStepStatus() async {
    final enabled = await SecurePinService.isPinSet();
    if (mounted) {
      setState(() => _twoStepEnabled = enabled);
    }
  }

  Future<void> _changeSpokenLanguage() async {
    await TranslationCapabilities.instance.refresh();
    if (!mounted) return;
    final unsupportedCodes = <String>{
      for (final language in CallLanguageRegistry.allLanguages)
        if (!TranslationCapabilities.instance.supports(language.code))
          language.code,
    };
    final picked = await showUniversalLanguagePicker(
      context,
      title: AppStrings.tr(ref, 'selectYourSpokenLanguage'),
      selectedCode: CallRepository.getMyLanguageCode(),
      languages: CallLanguageRegistry.allLanguages,
      unsupportedCodes: unsupportedCodes,
    );
    if (picked == null) return;
    final synced = await CallRepository.setMyLanguageCode(
      picked.code,
      isExplicit: true,
    );
    if (!mounted) return;
    setState(() {});
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(AppStrings.tr(ref, 'spokenLanguageFutureOnly')),
      ),
    );
    if (!synced) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            AppStrings.tr(ref, 'languagePreferenceSavedLocally'),
          ),
        ),
      );
    }
  }

  Future<void> _exportAccountData(BuildContext context) async {
    var dialogOpen = false;
    try {
      final token = await FirebaseAuth.instance.currentUser?.getIdToken();
      if (token == null) throw StateError('not signed in');
      if (context.mounted) {
        showAppProgressDialog(
          context: context,
          message: AppStrings.tr(ref, 'exportPreparing'),
        );
        dialogOpen = true;
      }
      final response = await http
          .get(
            Uri.parse(AppConfig.accountExportUrl),
            headers: await AppCheckService.withAppCheck({
              'Authorization': 'Bearer $token',
            }),
          )
          .timeout(const Duration(seconds: 90));
      if (response.statusCode != 200) {
        throw StateError('export_${response.statusCode}');
      }
      final dir = await getTemporaryDirectory();
      final file = File('${dir.path}/livocal-account-export.json');
      await file.writeAsString(response.body);
      if (context.mounted && dialogOpen) {
        Navigator.of(context, rootNavigator: true).pop();
        dialogOpen = false;
      }
      await Share.shareXFiles(
        [XFile(file.path, mimeType: 'application/json')],
        subject: 'Livocal account data',
      );
    } catch (e) {
      debugPrint('[AccountSettings] export failed: $e');
      if (context.mounted) {
        if (dialogOpen) {
          Navigator.of(context, rootNavigator: true).pop();
          dialogOpen = false;
        }
        showSnackBar(
          context: context,
          content: AppStrings.tr(ref, 'requestAccountInfoSub'),
          type: SnacBarType.error,
        );
      }
    }
  }

  void _showTwoStepDialog() {
    final pinController = TextEditingController();
    showAppDialog(
      context: context,
      title: AppStrings.tr(ref, 'appLockPin'),
      icon: Icons.pin_outlined,
      iconColor: _twoStepEnabled ? Colors.redAccent : AppColors.primary,
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            _twoStepEnabled
                ? AppStrings.tr(ref, 'enterCurrentPin')
                : AppStrings.tr(ref, 'enterNewPin'),
            style: const TextStyle(fontSize: 14),
          ),
          const SizedBox(height: 16),
          TextField(
            controller: pinController,
            keyboardType: TextInputType.number,
            maxLength: 6,
            obscureText: true,
            decoration: const InputDecoration(
              hintText: '• • • • • •',
              counterText: '',
              border: OutlineInputBorder(),
            ),
          ),
        ],
      ),
      actions: [
        AppDialogAction(
          label: AppStrings.tr(ref, 'cancel').toUpperCase(),
          onPressed: () => Navigator.pop(context),
        ),
        AppDialogAction(
          label: _twoStepEnabled
              ? AppStrings.tr(ref, 'confirmDisable')
              : AppStrings.tr(ref, 'enablePin'),
          isDestructive: _twoStepEnabled,
          isPrimary: !_twoStepEnabled,
          onPressed: () async {
            final enteredPin = pinController.text.trim();
            if (enteredPin.length != 6) {
              showSnackBar(
                context: context,
                content: AppStrings.tr(ref, 'enterValid6DigitPin'),
                type: SnacBarType.error,
              );
              return;
            }

            if (_twoStepEnabled) {
              final isCorrect = await SecurePinService.verifyPin(enteredPin);
              if (!mounted) return;
              if (!isCorrect) {
                showSnackBar(
                  context: context,
                  content: AppStrings.tr(ref, 'incorrectPin'),
                  type: SnacBarType.error,
                );
                return;
              }
              await SecurePinService.disablePin();
              if (!mounted) return;
              Navigator.pop(context);
              setState(() => _twoStepEnabled = false);
              showSnackBar(
                context: context,
                content: AppStrings.tr(ref, 'twoStepDisabledSuccess'),
                type: SnacBarType.info,
              );
            } else {
              await SecurePinService.setPin(enteredPin);
              if (!mounted) return;
              Navigator.pop(context);
              setState(() => _twoStepEnabled = true);
              showSnackBar(
                context: context,
                content: AppStrings.tr(ref, 'twoStepSavedSuccess'),
                type: SnacBarType.info,
              );
            }
          },
        ),
      ],
    );
  }

  void _showDeleteAccountDialog() {
    _deletePassword.clear();
    showAppDialog(
      context: context,
      title: AppStrings.tr(ref, 'deleteAccountTitle'),
      icon: Icons.delete_forever_rounded,
      iconColor: Colors.redAccent,
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(AppStrings.tr(ref, 'deleteAccountDesc')),
          const SizedBox(height: 8),
          Text(AppStrings.tr(ref, 'deleteAccountBullet1')),
          Text(AppStrings.tr(ref, 'deleteAccountBullet2')),
          Text(AppStrings.tr(ref, 'deleteAccountBullet3')),
          const SizedBox(height: 12),
          TextField(
            controller: _deletePassword,
            obscureText: true,
            decoration: InputDecoration(
              labelText: AppStrings.tr(ref, 'passwordOrCode'),
              border: const OutlineInputBorder(),
            ),
          ),
        ],
      ),
      actions: [
        AppDialogAction(
          label: AppStrings.tr(ref, 'cancel').toUpperCase(),
          onPressed: () => Navigator.pop(context),
        ),
        AppDialogAction(
          label: AppStrings.tr(ref, 'deleteAccountButton'),
          isDestructive: true,
          onPressed: () async {
            Navigator.pop(context);
            await AuthController.deleteAccount(
              context: context,
              ref: ref,
              userId: widget.user.id,
              currentPassword: _deletePassword.text,
            );
          },
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Scaffold(
      appBar: AppBar(
        backgroundColor: isDark ? AppColors.darkSurface : AppColors.primary,
        foregroundColor: Colors.white,
        scrolledUnderElevation: 0,
        iconTheme: const IconThemeData(color: Colors.white),
        actionsIconTheme: const IconThemeData(color: Colors.white),
        title: Text(
          AppStrings.tr(ref, 'account'),
          style: const TextStyle(
            color: Colors.white,
            fontWeight: FontWeight.bold,
          ),
        ),
      ),
      body: ListView(
        padding: const EdgeInsets.only(bottom: 24),
        children: [
          SettingsGroup(
            title: AppStrings.tr(ref, 'securityAndAccess'),
            rows: [
              SettingsRow(
                icon: Icons.password_rounded,
                title: AppStrings.tr(ref, 'passwordField'),
                subtitle:
                    (SharedPref.instance.getBool('otp_has_password') ?? false)
                        ? AppStrings.tr(ref, 'changePasswordTitle')
                        : AppStrings.tr(ref, 'setPassword'),
                onTap: () {
                  Navigator.push(
                    context,
                    MaterialPageRoute(
                      builder: (_) => const ChangePasswordScreen(),
                    ),
                  );
                },
              ),
              SettingsRow(
                icon: Icons.verified_user_outlined,
                title: AppStrings.tr(ref, 'twoFactorAuthentication'),
                subtitle: AppStrings.tr(ref, 'twoFactorSubtitle'),
                onTap: () {
                  Navigator.push(
                    context,
                    MaterialPageRoute(
                      builder: (_) => const TwoFactorSettingsScreen(),
                    ),
                  );
                },
              ),
              SettingsRow(
                icon: Icons.pin_outlined,
                title: AppStrings.tr(ref, 'appLockPin'),
                subtitle: _twoStepEnabled
                    ? AppStrings.tr(ref, 'twoStepEnabledSub')
                    : AppStrings.tr(ref, 'twoStepDisabledSub'),
                onTap: _showTwoStepDialog,
              ),
            ],
          ),
          SettingsGroup(
            title: AppStrings.tr(ref, 'languageAndCalls'),
            rows: [
              SettingsRow(
                icon: Icons.translate_rounded,
                title: AppStrings.tr(ref, 'spokenLanguage'),
                subtitle: CallLanguageRegistry.fromCode(
                  CallRepository.getMyLanguageCode(),
                ).displayLabel,
                onTap: _changeSpokenLanguage,
              ),
            ],
          ),
          SettingsGroup(
            title: AppStrings.tr(ref, 'accountManagement'),
            rows: [
              SettingsRow(
                icon: Icons.phone_android_outlined,
                title: AppStrings.tr(ref, 'changeNumber'),
                subtitle:
                    '${AppStrings.tr(ref, 'currentNumber')}${widget.user.phone.getFormattedNumber()}',
                onTap: () {
                  Navigator.push(
                    context,
                    MaterialPageRoute(
                      builder: (_) => ChangeNumberScreen(user: widget.user),
                    ),
                  );
                },
              ),
              SettingsRow(
                icon: Icons.description_outlined,
                title: AppStrings.tr(ref, 'requestAccountInfo'),
                subtitle: AppStrings.tr(ref, 'requestAccountInfoSub'),
                onTap: () => _exportAccountData(context),
              ),
              SettingsRow(
                icon: Icons.delete_outline,
                title: AppStrings.tr(ref, 'deleteMyAccount'),
                subtitle: AppStrings.tr(ref, 'deleteMyAccountSub'),
                isDestructive: true,
                onTap: _showDeleteAccountDialog,
              ),
            ],
          ),
        ],
      ),
    );
  }
}
