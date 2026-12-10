import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:livocal/shared/utils/app_localizations.dart';

void main() {
  const keys = [
    'invalidPhoneTitle',
    'confirmPhoneTitle',
    'loggingIn',
    'phoneRequired',
    'phoneInvalidForCountry',
    'invalidCountryCode',
    'pickPhotoTitle',
    'networkErrorTitle',
    'languageRequiredTitle',
    'requestingVerification',
    'oopsError',
    'verificationSessionMissing',
    'verifyingOtp',
    'invalidOtp',
    'verificationFailed',
    'smsSendFailed',
    'notSignedIn',
    'searchCountry',
    'otpSent',
    'couldNotOpenLink',
    'errorOpeningBrowser',
    'tryAgain',
    'add',
    'helloWave',
    'couldNotSendCode',
    'accountDeletionFailed',
    'reauthRequired',
    'reauthInvalid',
    'currentPassword',
    'passwordOrCode',
    'setPasswordRequired',
    'youEnteredNumber',
    'isThisOk',
    'phoneNumberLabel',
    'acceptCall',
    'declineCall',
    'callBack',
  ];

  test('auth/call flow keys exist in every locale', () {
    for (final lang in AppStrings.supportedLanguages) {
      final dict = AppStrings.localizedValues[lang]!;
      for (final key in keys) {
        expect(
          dict[key]?.trim().isNotEmpty,
          isTrue,
          reason: '$lang is missing $key',
        );
      }
    }
  });

  test('critical auth/call strings no longer bypass AppStrings', () {
    const forbidden = [
      'Invalid Phone Number',
      'Confirm Phone Number',
      'Logging in...',
      'Please enter your phone number.',
      'Invalid country code.',
      'Oops! An error occurred',
      'Verification session missing',
      'Verifying OTP...',
      'Invalid OTP! Please try again.',
      'Verification failed: ',
      'Failed to send SMS',
      'Please enter a valid phone number',
      "Text('Try again')",
      "Text('Cancel')",
      "Text('Add')",
      "subtitle: 'Missed Call'",
      'Hello! 👋',
      'Could not send the code',
      'Account deletion could not be completed',
      'You entered the phone number:',
      'Is this OK',
      "textAccept: 'Accept'",
      "textDecline: 'Decline'",
      "callbackText: 'Call back'",
      "hint: 'Phone number'",
    ];
    const files = [
      'lib/features/auth/controllers/login_controller.dart',
      'lib/features/auth/controllers/verification_controller.dart',
      'lib/features/auth/controllers/user_details_controller.dart',
      'lib/features/auth/views/countries.dart',
      'lib/features/auth/views/verification.dart',
      'lib/features/auth/views/welcome.dart',
      'lib/features/auth/views/login.dart',
      'lib/features/auth/data/repositories/auth_repository.dart',
      'lib/features/auth/domain/auth_service.dart',
      'lib/features/calls/views/widgets/direct_dial_sheet.dart',
      'lib/features/calls/views/outgoing_call_screen.dart',
      'lib/features/calls/services/call_kit_service.dart',
      'lib/features/freelancer/widgets/tag_input_field.dart',
      'lib/features/chat/views/chat.dart',
      'lib/features/settings/views/change_number_screen.dart',
    ];
    for (final path in files) {
      final source = File(path).readAsStringSync();
      for (final text in forbidden) {
        expect(
          source.contains(text),
          isFalse,
          reason: '$path still hardcodes "$text"',
        );
      }
    }
  });
}
