import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

abstract class AuthenticationRepository {
  Future<bool> verifyOtp(
    String verificationID,
    String smsCode,
  );

  Future<bool> verifyTwoFactor(String challengeId, String code);

  Future<PasswordLoginOutcome> loginWithPassword({
    required String phone,
    required String password,
  });

  Future<bool> setPassword(String password);

  Future<bool> changePassword({
    required String currentPassword,
    required String newPassword,
  });

  Future<void> signInWithPhone(BuildContext context, ProviderRef ref,
      String phoneNumber, void Function(String code) onCodeSent);

  Future<bool> registerUser(Map<String, dynamic> userData);
}

/// Result of a phone + password login attempt.
class PasswordLoginOutcome {
  final bool success;
  final bool twoFactorRequired;
  final bool noPassword;
  final bool locked;
  final bool weakPassword;
  final bool invalidCurrentPassword;
  final int retryAfterSeconds;

  const PasswordLoginOutcome({
    this.success = false,
    this.twoFactorRequired = false,
    this.noPassword = false,
    this.locked = false,
    this.weakPassword = false,
    this.invalidCurrentPassword = false,
    this.retryAfterSeconds = 0,
  });
}
