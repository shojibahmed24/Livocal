import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart' as http;
import 'package:livocal/features/auth/domain/repositories/auth_repository.dart';
import 'package:livocal/shared/constants/app_config.dart';
import 'package:livocal/shared/services/app_check_service.dart';
import 'package:livocal/shared/services/analytics_service.dart';
import 'package:livocal/shared/utils/shared_pref.dart';
import 'package:livocal/shared/utils/app_localizations.dart';
import 'package:livocal/shared/utils/snackbars.dart';

final authRepositoryProvider = Provider((ref) {
  return FirebaseAuthRepository(
    auth: FirebaseAuth.instance,
    firestore: FirebaseFirestore.instance,
  );
});

class FirebaseAuthRepository implements AuthenticationRepository {
  final FirebaseAuth auth;
  final FirebaseFirestore firestore;
  final http.Client client;

  /// Set when the relay asks for a TOTP code instead of returning a token.
  static String? pendingTwoFactorChallengeId;
  static String? pendingTwoFactorPhone;
  static String? pendingPasswordResetToken;

  /// Extracts the one-time proof that permits replacing an existing password.
  static String? resetTokenFrom(Map<String, dynamic> data) {
    final token = data['resetToken'];
    return token is String && token.isNotEmpty ? token : null;
  }

  FirebaseAuthRepository({
    required this.auth,
    required this.firestore,
    http.Client? client,
  }) : client = client ?? http.Client();

  /// E.164-ish normalizer; the relay normalizes again before sending.
  /// Only local Bangladeshi formats are upgraded to +880; foreign national
  /// numbers are not silently rewritten to Bangladesh's dial code.
  String _normalizePhone(String raw) {
    final text = raw.trim();
    var digits = text.replaceAll(RegExp(r'\D'), '');
    if (text.startsWith('+')) return '+$digits';
    if (digits.startsWith('00')) {
      return '+${digits.substring(2)}';
    }
    if (RegExp(r'^01[3-9]\d{8}$').hasMatch(digits)) {
      return '+880${digits.substring(1)}';
    }
    if (RegExp(r'^1[3-9]\d{8}$').hasMatch(digits)) {
      return '+880$digits';
    }
    return '+$digits';
  }

  Map<String, dynamic> _body(http.Response response) {
    try {
      final decoded = jsonDecode(response.body);
      return decoded is Map<String, dynamic> ? decoded : <String, dynamic>{};
    } catch (_) {
      return <String, dynamic>{};
    }
  }

  @override
  Future<bool> verifyOtp(
    String verificationID,
    String smsCode,
  ) async {
    final phone = _normalizePhone(verificationID);
    try {
      final response = await client
          .post(
            Uri.parse(AppConfig.otpVerifyUrl),
            headers: await AppCheckService.withAppCheck({
              'Content-Type': 'application/json',
            }),
            body: jsonEncode({'phone': phone, 'code': smsCode}),
          )
          .timeout(const Duration(seconds: 20));

      final data = _body(response);
      pendingTwoFactorChallengeId = null;
      pendingTwoFactorPhone = null;
      pendingPasswordResetToken = null;
      if (response.statusCode == 200 &&
          data['twoFactorRequired'] == true &&
          data['challengeId'] is String) {
        pendingTwoFactorChallengeId = data['challengeId'] as String;
        pendingTwoFactorPhone = phone;
        SharedPref.instance
            .setBool('otp_has_password', data['hasPassword'] == true);
        return false;
      }
      if (response.statusCode == 200 && data['token'] is String) {
        final cred = await auth.signInWithCustomToken(data['token'] as String);
        SharedPref.instance
            .setBool('otp_is_new_user', data['isNewUser'] == true);
        SharedPref.instance
            .setBool('otp_has_password', data['hasPassword'] == true);
        SharedPref.instance.setString('otp_phone_e164', phone);
        pendingPasswordResetToken = resetTokenFrom(data);
        debugPrint(
            '[AuthRepository] OTP verified via relay: uid=${cred.user?.uid}');
        AnalyticsService.log('login_success', {
          'method': 'phone_otp',
          'is_new_user': data['isNewUser'] == true ? 'true' : 'false',
        });
        return cred.user != null;
      }

      debugPrint(
          '[AuthRepository] OTP verify rejected: status=${response.statusCode} '
          'code=${data['error']}');
      return false;
    } catch (e, st) {
      debugPrint('[AuthRepository] verifyOtp error: $e\n$st');
      return false;
    }
  }

  @override
  Future<bool> verifyTwoFactor(String challengeId, String code) async {
    try {
      final response = await client
          .post(
            Uri.parse(AppConfig.twoFactorVerifyUrl),
            headers: await AppCheckService.withAppCheck({
              'Content-Type': 'application/json',
            }),
            body: jsonEncode({'challengeId': challengeId, 'code': code}),
          )
          .timeout(const Duration(seconds: 20));
      final data = _body(response);
      if (response.statusCode == 200 && data['token'] is String) {
        final cred = await auth.signInWithCustomToken(data['token'] as String);
        SharedPref.instance
            .setBool('otp_is_new_user', data['isNewUser'] == true);
        SharedPref.instance
            .setBool('otp_has_password', data['hasPassword'] == true);
        if (pendingTwoFactorPhone != null) {
          SharedPref.instance
              .setString('otp_phone_e164', pendingTwoFactorPhone!);
        }
        pendingPasswordResetToken = resetTokenFrom(data);
        pendingTwoFactorChallengeId = null;
        pendingTwoFactorPhone = null;
        AnalyticsService.log('login_success', {
          'method': 'phone_otp_2fa',
          'is_new_user': data['isNewUser'] == true ? 'true' : 'false',
        });
        return cred.user != null;
      }
      debugPrint('[AuthRepository] 2FA rejected: ${response.statusCode}');
      return false;
    } catch (e, st) {
      debugPrint('[AuthRepository] verifyTwoFactor error: $e\n$st');
      return false;
    }
  }

  Future<Map<String, String>?> _authHeaders() async {
    final token = await auth.currentUser?.getIdToken();
    if (token == null || token.isEmpty) return null;
    return AppCheckService.withAppCheck({
      'Content-Type': 'application/json',
      'Authorization': 'Bearer $token',
    });
  }

  @override
  Future<PasswordLoginOutcome> loginWithPassword({
    required String phone,
    required String password,
  }) async {
    final normalized = _normalizePhone(phone);
    try {
      final response = await client
          .post(
            Uri.parse(AppConfig.passwordLoginUrl),
            headers: await AppCheckService.withAppCheck({
              'Content-Type': 'application/json',
            }),
            body: jsonEncode({'phone': normalized, 'password': password}),
          )
          .timeout(const Duration(seconds: 20));

      final data = _body(response);
      pendingTwoFactorChallengeId = null;
      pendingTwoFactorPhone = null;

      if (response.statusCode == 200 &&
          data['twoFactorRequired'] == true &&
          data['challengeId'] is String) {
        pendingTwoFactorChallengeId = data['challengeId'] as String;
        pendingTwoFactorPhone = normalized;
        SharedPref.instance
            .setBool('otp_has_password', data['hasPassword'] == true);
        SharedPref.instance.setString('otp_phone_e164', normalized);
        return const PasswordLoginOutcome(twoFactorRequired: true);
      }

      if (response.statusCode == 200 && data['token'] is String) {
        final cred = await auth.signInWithCustomToken(data['token'] as String);
        SharedPref.instance
            .setBool('otp_is_new_user', data['isNewUser'] == true);
        SharedPref.instance
            .setBool('otp_has_password', data['hasPassword'] == true);
        SharedPref.instance.setString('otp_phone_e164', normalized);
        AnalyticsService.log('login_success', {
          'method': 'phone_password',
          'is_new_user': data['isNewUser'] == true ? 'true' : 'false',
        });
        return PasswordLoginOutcome(success: cred.user != null);
      }

      if (response.statusCode == 409 && data['error'] == 'NO_PASSWORD') {
        return const PasswordLoginOutcome(noPassword: true);
      }
      if (response.statusCode == 429) {
        return PasswordLoginOutcome(
          locked: true,
          retryAfterSeconds: (data['retryAfter'] as num?)?.toInt() ?? 0,
        );
      }
      debugPrint(
          '[AuthRepository] password login rejected: status=${response.statusCode} '
          'code=${data['error']}');
      return const PasswordLoginOutcome();
    } catch (e, st) {
      debugPrint('[AuthRepository] password login error: $e\n$st');
      return const PasswordLoginOutcome();
    }
  }

  @override
  Future<bool> setPassword(String password) async {
    try {
      final headers = await _authHeaders();
      if (headers == null) return false;
      final response = await client
          .post(
            Uri.parse(AppConfig.passwordSetUrl),
            headers: headers,
            body: jsonEncode({
              'password': password,
              if (pendingPasswordResetToken != null &&
                  pendingPasswordResetToken!.isNotEmpty)
                'resetToken': pendingPasswordResetToken,
            }),
          )
          .timeout(const Duration(seconds: 20));
      final data = _body(response);
      if (response.statusCode == 200 && data['ok'] == true) {
        SharedPref.instance.setBool('otp_has_password', true);
        pendingPasswordResetToken = null;
        return true;
      }
      if (data['error'] == 'INVALID_RESET_TOKEN') {
        pendingPasswordResetToken = null;
      }
      debugPrint(
          '[AuthRepository] set password rejected: status=${response.statusCode} '
          'code=${data['error']}');
      return false;
    } catch (e, st) {
      debugPrint('[AuthRepository] set password error: $e\n$st');
      return false;
    }
  }

  @override
  Future<bool> changePassword({
    required String currentPassword,
    required String newPassword,
  }) async {
    try {
      final headers = await _authHeaders();
      if (headers == null) return false;
      final response = await client
          .post(
            Uri.parse(AppConfig.passwordChangeUrl),
            headers: headers,
            body: jsonEncode({
              'currentPassword': currentPassword,
              'newPassword': newPassword,
            }),
          )
          .timeout(const Duration(seconds: 20));
      final data = _body(response);
      if (response.statusCode == 200 && data['ok'] == true) {
        return true;
      }
      debugPrint(
          '[AuthRepository] change password rejected: status=${response.statusCode} '
          'code=${data['error']}');
      return false;
    } catch (e, st) {
      debugPrint('[AuthRepository] change password error: $e\n$st');
      return false;
    }
  }

  @override
  Future<void> signInWithPhone(
    BuildContext context,
    ProviderRef ref,
    String phoneNumber,
    void Function(String code) onCodeSent,
  ) async {
    final phone = _normalizePhone(phoneNumber);
    try {
      debugPrint(
          '[AuthRepository] OTP send for: ${phone.length > 4 ? '***${phone.substring(phone.length - 4)}' : '***'}');
      final response = await client
          .post(
            Uri.parse(AppConfig.otpSendUrl),
            headers: await AppCheckService.withAppCheck({
              'Content-Type': 'application/json',
            }),
            body: jsonEncode({'phone': phone}),
          )
          .timeout(const Duration(seconds: 25));

      final data = _body(response);
      if (response.statusCode == 200 && data['ok'] == true) {
        onCodeSent(phone);
        if (context.mounted) {
          Navigator.pop(context);
          showSnackBar(
            context: context,
            content: "6-Digit SMS Code Sent!",
            type: SnacBarType.info,
          );
        }
        return;
      }

      final message =
          (data['message'] ?? AppStrings.current('couldNotSendCode'))
              .toString();
      debugPrint(
          '[AuthRepository] OTP send rejected: status=${response.statusCode} '
          'code=${data['error']}');
      if (context.mounted) {
        Navigator.pop(context);
        showSnackBar(
          context: context,
          content: message,
          type: SnacBarType.error,
        );
      }
    } catch (e, st) {
      debugPrint('[AuthRepository] signInWithPhone error: $e\n$st');
      if (context.mounted) {
        Navigator.pop(context);
        showSnackBar(
          context: context,
          content: AppStrings.current('smsSendFailed'),
          type: SnacBarType.error,
        );
      }
    }
  }

  @override
  Future<bool> registerUser(Map<String, dynamic> userData) async {
    try {
      await firestore
          .collection('users')
          .doc(userData['id'])
          .set(userData, SetOptions(merge: true))
          .timeout(const Duration(seconds: 5));
      return true;
    } catch (e) {
      debugPrint('Firestore registerUser error: $e');
      return false;
    }
  }
}
