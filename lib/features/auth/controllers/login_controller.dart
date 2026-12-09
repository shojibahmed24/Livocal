import 'package:country_picker/country_picker.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart' as fba;
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:phone_number/phone_number.dart';
import 'package:livocal/features/auth/data/repositories/auth_repository.dart';
import 'package:livocal/features/auth/domain/auth_service.dart';
import 'package:livocal/features/auth/views/auth_complete.dart';
import 'package:livocal/features/auth/views/countries.dart';
import 'package:livocal/features/auth/views/two_factor_challenge_screen.dart';
import 'package:livocal/features/auth/views/user_details.dart';
import 'package:livocal/shared/utils/abc.dart';
import 'package:livocal/shared/utils/app_dialog.dart';
import 'package:livocal/shared/utils/app_localizations.dart';
import 'package:livocal/shared/utils/phone_normalizer.dart';
import 'package:livocal/shared/utils/shared_pref.dart';
import 'package:livocal/shared/utils/snackbars.dart';

import '../../../shared/models/user.dart';
import '../views/verification.dart';

Country _resolveDefaultCountry() {
  try {
    final saved = SharedPref.instance.getString('last_country_code');
    if (saved != null && saved.isNotEmpty) {
      final match = countriesList.where(
        (c) => c.countryCode.toUpperCase() == saved.toUpperCase(),
      );
      if (match.isNotEmpty) return match.first;
    }
    final deviceLocale = WidgetsBinding.instance.platformDispatcher.locale;
    final countryCode = deviceLocale.countryCode;
    if (countryCode != null && countryCode.isNotEmpty) {
      final match = countriesList.where(
        (c) => c.countryCode.toUpperCase() == countryCode.toUpperCase(),
      );
      if (match.isNotEmpty) {
        return match.first;
      }
    }
  } catch (e) {
    debugPrint('[LoginController] Default country resolution error: $e');
  }

  // Default to Bangladesh (BD / +880) for Livocal core userbase
  final bd = countriesList.where((c) => c.countryCode.toUpperCase() == 'BD');
  if (bd.isNotEmpty) {
    return bd.first;
  }

  return Country(
    phoneCode: '880',
    countryCode: 'BD',
    e164Sc: 0,
    geographic: true,
    level: 1,
    name: 'Bangladesh',
    example: '1712345678',
    displayName: 'Bangladesh (BD) [+880]',
    fullExampleWithPlusSign: '+8801712345678',
    displayNameNoCountryCode: 'Bangladesh (BD)',
    e164Key: '880-BD-0',
  );
}

final defaultCountryProvider = Provider<Country>(
  (ref) => _resolveDefaultCountry(),
);

final loginControllerProvider =
    StateNotifierProvider.autoDispose<LoginController, Country>(
  (ref) => LoginController(ref),
);

class LoginController extends StateNotifier<Country> {
  LoginController(this.ref) : super(ref.read(defaultCountryProvider));

  final AutoDisposeStateNotifierProviderRef ref;
  late PhoneNumberEditingController phoneNumberController;
  late final TextEditingController phoneCodeController;
  late final TextEditingController passwordController = TextEditingController();

  void init(phoneNumberListener) {
    phoneCodeController = TextEditingController(
      text: state.phoneCode,
    );
    phoneNumberController = PhoneNumberEditingController(
      PhoneNumberUtil(),
      regionCode: state.countryCode,
      behavior: PhoneInputBehavior.strict,
    );

    phoneNumberController.addListener(phoneNumberListener);
  }

  @override
  void dispose() {
    phoneNumberController.dispose();
    phoneCodeController.dispose();
    passwordController.dispose();
    super.dispose();
  }

  Future<void> updateSelectedCountry(
    Country country, [
    bool editPhoneCode = false,
  ]) async {
    if (state == country) return;

    await _formatPhoneNumber(country.countryCode);
    state = country;
    try {
      await SharedPref.instance
          .setString('last_country_code', country.countryCode);
    } catch (_) {}

    if (editPhoneCode) _updatePhoneCode(country.phoneCode);
  }

  void _updatePhoneCode(String phoneCode) {
    phoneCodeController.text = phoneCode;
  }

  Future<void> _formatPhoneNumber(String countryCode) async {
    final formattedPhoneNumber = await PhoneNumberUtil().format(
        phoneNumberController.text
            .replaceAll('-', '')
            .replaceAll('(', '')
            .replaceAll(')', '')
            .replaceAll(' ', ''),
        countryCode);

    phoneNumberController.dispose();
    phoneNumberController = PhoneNumberEditingController(
      PhoneNumberUtil(),
      text: formattedPhoneNumber,
      regionCode: countryCode,
      behavior: PhoneInputBehavior.strict,
    );
  }

  void onPhoneCodeChanged(String value) async {
    Country country;
    if (value.isEmpty) {
      country = Country(
        phoneCode: '',
        countryCode: '',
        e164Sc: -1,
        geographic: false,
        level: -1,
        name: 'No such country',
        example: '',
        displayName: 'No such country',
        fullExampleWithPlusSign: '',
        displayNameNoCountryCode: 'No such country',
        e164Key: '',
      );
    } else {
      List results = countriesList
          .where(
            (country) => country.phoneCode == value,
          )
          .toList();

      if (results.isEmpty) {
        country = Country(
          phoneCode: value,
          countryCode: '',
          e164Sc: -1,
          geographic: false,
          level: -1,
          name: 'No such country',
          example: '',
          displayName: 'No such country',
          fullExampleWithPlusSign: '',
          displayNameNoCountryCode: 'No such country',
          e164Key: '',
        );
      } else {
        country = results[0];
      }
    }

    updateSelectedCountry(country);
  }

  void onNextBtnPressed(context) async {
    // Accept both `01775-290702` and `+8801775290702`: one canonical E.164
    // value is used for validation, Firebase Auth and the stored Phone.
    final parts = PhoneNormalizer.parse(
      countryCode: state.phoneCode,
      input: phoneNumberController.text,
    );
    final String phoneNumberWithCode = parts?.e164 ??
        '+${state.phoneCode.trim()} ${phoneNumberController.text.trim()}';

    bool isValidPhoneNumber = parts != null;
    if (isValidPhoneNumber) {
      try {
        isValidPhoneNumber = await PhoneNumberUtil().validate(parts.e164);
      } catch (e, st) {
        debugPrint('[LoginController] PhoneNumberUtil validate error: $e\n$st');
        isValidPhoneNumber = false;
      }
    }

    String errorMsg = '';
    if (state.name == 'No such country') {
      errorMsg = 'Invalid country code.';

      if (isValidPhoneNumber) {
        isValidPhoneNumber = !isValidPhoneNumber;
      }
    }

    if (!isValidPhoneNumber) {
      if (errorMsg.isEmpty) {
        errorMsg = ref
                .read(loginControllerProvider.notifier)
                .phoneNumberController
                .text
                .isEmpty
            ? 'Please enter your phone number.'
            : 'The phone number your entered is invalid '
                'for the country: ${state.name}';
      }

      return showAppDialog(
        context: context,
        title: 'Invalid Phone Number',
        icon: Icons.error_outline_rounded,
        iconColor: Theme.of(context).colorScheme.error,
        contentText: errorMsg,
        actions: [
          AppDialogAction(
            label: 'OK',
            isPrimary: true,
            onPressed: () => Navigator.of(context).pop(),
          ),
        ],
      );
    }

    final isDark = Theme.of(context).brightness == Brightness.dark;
    showAppDialog(
      context: context,
      barrierDismissible: false,
      title: 'Confirm Phone Number',
      icon: Icons.phone_android_rounded,
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'You entered the phone number:',
            style: TextStyle(
              fontSize: 14,
              color: isDark ? const Color(0xFF8A96B2) : Colors.black87,
            ),
          ),
          const SizedBox(height: 12.0),
          Text(
            phoneNumberWithCode,
            style: const TextStyle(
              fontSize: 17,
              fontWeight: FontWeight.bold,
              letterSpacing: 0.5,
            ),
          ),
          const SizedBox(height: 12.0),
          Text(
            'Is this OK, or would you like to edit the number?',
            style: TextStyle(
              fontSize: 13.5,
              color: isDark ? const Color(0xFF8A96B2) : Colors.black54,
            ),
          ),
        ],
      ),
      actions: [
        AppDialogAction(
          label: 'EDIT',
          onPressed: () => Navigator.of(context).pop(),
        ),
        AppDialogAction(
          label: 'OK',
          isPrimary: true,
          onPressed: () {
            Navigator.of(context).pop();
            final String code = parts?.code ?? '+${state.phoneCode.trim()}';
            final String national = parts?.number ??
                phoneNumberController.text
                    .replaceAll(' ', '')
                    .replaceAll('-', '')
                    .replaceAll('(', '')
                    .replaceAll(')', '');
            final phone = Phone(
              code: code,
              number: national,
              formattedNumber: parts?.e164 ??
                  PhoneNormalizer.formatDisplay('$code$national'),
            );

            Navigator.of(context).pushAndRemoveUntil(
              MaterialPageRoute(
                builder: (context) => VerificationPage(phone: phone),
              ),
              (route) => false,
            );
          },
        ),
      ],
    );
  }

  String _t(String key, {Map<String, String>? args}) {
    final lang = ref.read(appLocaleProvider).languageCode;
    return AppStrings.get(key, lang, args: args);
  }

  /// Phone + password login. No SMS is sent here.
  Future<void> onPasswordLoginPressed(BuildContext context) async {
    final parts = PhoneNormalizer.parse(
      countryCode: state.phoneCode,
      input: phoneNumberController.text,
    );
    if (parts == null) {
      showSnackBar(
        context: context,
        content: _t('invalidPhoneNumber'),
        type: SnacBarType.error,
      );
      return;
    }

    final password = passwordController.text;
    if (password.isEmpty) {
      showSnackBar(
        context: context,
        content: _t('passwordField'),
        type: SnacBarType.error,
      );
      return;
    }

    final phone = Phone(
      code: parts.code,
      number: parts.number,
      formattedNumber: parts.e164,
    );

    showAppProgressDialog(
      context: context,
      message: 'Logging in...',
    );

    final outcome = await ref
        .read(authControllerProvider)
        .loginWithPassword(phone: parts.e164, password: password);

    if (!context.mounted) return;
    Navigator.of(context, rootNavigator: true).pop();

    if (outcome.twoFactorRequired) {
      final challengeId = FirebaseAuthRepository.pendingTwoFactorChallengeId;
      if (challengeId == null || challengeId.isEmpty) {
        showSnackBar(
          context: context,
          content: _t('incorrectPassword'),
          type: SnacBarType.error,
        );
        return;
      }
      final ok = await Navigator.of(context).push<bool>(
            MaterialPageRoute(
              builder: (_) => TwoFactorChallengeScreen(
                challengeId: challengeId,
                phone:
                    FirebaseAuthRepository.pendingTwoFactorPhone ?? parts.e164,
              ),
            ),
          ) ??
          false;
      if (!ok || !context.mounted) return;
      await _openSignedInUser(context, phone);
      return;
    }

    if (outcome.success) {
      await _openSignedInUser(context, phone);
      return;
    }

    if (outcome.noPassword) {
      if (!context.mounted) return;
      await showAppDialog(
        context: context,
        title: _t('noPasswordTitle'),
        icon: Icons.lock_open_rounded,
        contentText: _t('noPasswordForNumber'),
        actions: [
          AppDialogAction(
            label: _t('cancel'),
            onPressed: () => Navigator.of(context).pop(),
          ),
          AppDialogAction(
            label: _t('loginWithSms'),
            isPrimary: true,
            onPressed: () {
              Navigator.of(context).pop();
              Navigator.of(context).pushAndRemoveUntil(
                MaterialPageRoute(
                  builder: (_) => VerificationPage(phone: phone),
                ),
                (route) => false,
              );
            },
          ),
        ],
      );
      return;
    }

    if (outcome.locked) {
      final minutes = (outcome.retryAfterSeconds / 60).ceil().clamp(1, 60);
      showSnackBar(
        context: context,
        content: _t('passwordLocked', args: {'minutes': '$minutes'}),
        type: SnacBarType.error,
      );
      return;
    }

    showSnackBar(
      context: context,
      content: _t('incorrectPassword'),
      type: SnacBarType.error,
    );
  }

  Future<void> _openSignedInUser(BuildContext context, Phone phone) async {
    final uid = fba.FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return;
    try {
      final doc =
          await FirebaseFirestore.instance.collection('users').doc(uid).get();
      if (!doc.exists) {
        if (!context.mounted) return;
        Navigator.of(context).pushAndRemoveUntil(
          MaterialPageRoute(
            builder: (_) => UserProfileCreationPage(phone: phone),
          ),
          (route) => false,
        );
        return;
      }
      final data = Map<String, dynamic>.from(doc.data() ?? {});
      data['id'] = uid;
      data['phone'] = phone.toMap();
      data['name'] = data['name'] ?? phone.formattedNumber;
      data['avatarUrl'] = data['avatarUrl'] ?? '';
      data['activityStatus'] = data['activityStatus'] ?? 'Offline';
      final user = User.fromMap(data);
      if (!context.mounted) return;
      Navigator.of(context).pushAndRemoveUntil(
        MaterialPageRoute(builder: (_) => AuthCompletePage(user: user)),
        (route) => false,
      );
    } catch (e) {
      debugPrint('[LoginController] load signed-in user error: $e');
      if (context.mounted) {
        showSnackBar(
          context: context,
          content: _t('incorrectPassword'),
          type: SnacBarType.error,
        );
      }
    }
  }

  /// Forgot password: verify the phone once by SMS, then set a new password.
  void onForgotPasswordPressed(BuildContext context) {
    final parts = PhoneNormalizer.parse(
      countryCode: state.phoneCode,
      input: phoneNumberController.text,
    );
    if (parts == null) {
      showSnackBar(
        context: context,
        content: _t('invalidPhoneNumber'),
        type: SnacBarType.error,
      );
      return;
    }
    final phone = Phone(
      code: parts.code,
      number: parts.number,
      formattedNumber: parts.e164,
    );
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => VerificationPage(
          phone: phone,
          resetPassword: true,
        ),
      ),
    );
  }

  void showCountryPage(BuildContext context) {
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: ((context) => const CountryPage()),
      ),
    );
  }
}

final countryPickerControllerProvider =
    StateNotifierProvider.autoDispose<CountryPickerController, List<Country>>(
  (ref) => CountryPickerController(ref),
);

class CountryPickerController extends StateNotifier<List<Country>> {
  CountryPickerController(this.ref) : super(countriesList);
  final AutoDisposeStateNotifierProviderRef ref;
  late final TextEditingController searchController;
  late final List<Country> _countries;

  void init() {
    searchController = TextEditingController();
    _countries = countriesList;
  }

  @override
  void dispose() {
    searchController.dispose();
    super.dispose();
  }

  void initialUpdate() {
    final selectedCountry = ref.read(loginControllerProvider);

    state = [
      selectedCountry,
      ...countriesList.where((country) => country != selectedCountry)
    ];
  }

  void setCountry(BuildContext context, Country country) {
    ref
        .read(loginControllerProvider.notifier)
        .updateSelectedCountry(country, true)
        .whenComplete(() => Navigator.of(context).pop());
  }

  void onCrossPressed() {
    searchController.clear();
    state = _countries;
  }

  void updateSearchResults(String query) {
    query = query.toLowerCase().trim();
    state = _countries
        .where(
          (country) => country.name.toLowerCase().startsWith(query),
        )
        .toList();
  }
}
