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

  FirebaseAuthRepository({
    required this.auth,
    required this.firestore,
    http.Client? client,
  }) : client = client ?? http.Client();

  /// E.164-ish normalizer; the relay normalizes again before sending.
  String _normalizePhone(String raw) {
    var digits = raw.replaceAll(RegExp(r'\D'), '');
    if (digits.startsWith('00')) digits = digits.substring(2);
    if (digits.length == 11 && digits.startsWith('0')) {
      digits = '880${digits.substring(1)}';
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
      if (response.statusCode == 200 &&
          data['twoFactorRequired'] == true &&
          data['challengeId'] is String) {
        pendingTwoFactorChallengeId = data['challengeId'] as String;
        pendingTwoFactorPhone = phone;
        return false;
      }
      if (response.statusCode == 200 && data['token'] is String) {
        final cred = await auth.signInWithCustomToken(data['token'] as String);
        SharedPref.instance
            .setBool('otp_is_new_user', data['isNewUser'] == true);
        SharedPref.instance.setString('otp_phone_e164', phone);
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
        if (pendingTwoFactorPhone != null) {
          SharedPref.instance.setString(
              'otp_phone_e164', pendingTwoFactorPhone!);
        }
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

      final message = (data['message'] ?? 'Could not send the code.').toString();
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
          content: 'Failed to send SMS. Please try again.',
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
