import 'package:livocal/features/calls/repositories/call_repository.dart';
import 'package:livocal/features/calls/services/gemini_live_translator.dart';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/legacy.dart';
import 'package:firebase_auth/firebase_auth.dart' hide User;
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:http/http.dart' as http;
import 'package:image_picker/image_picker.dart';
import 'package:livocal/features/auth/data/repositories/auth_repository.dart';
import 'package:livocal/features/auth/domain/repositories/auth_repository.dart'
    show PasswordLoginOutcome;
import 'package:livocal/features/auth/views/welcome.dart';
import 'package:livocal/shared/constants/app_config.dart';
import 'package:livocal/shared/models/user.dart';
import 'package:livocal/shared/repositories/firebase_firestore.dart';
import 'package:livocal/shared/repositories/push_notifications.dart';
import 'package:livocal/shared/services/room_token_store.dart';
import 'package:livocal/shared/repositories/isar_db.dart';
import 'package:livocal/shared/services/image_upload_service.dart';
import 'package:livocal/shared/services/app_check_service.dart';
import 'package:livocal/shared/utils/snackbars.dart';
import 'package:livocal/shared/utils/app_localizations.dart';
import 'package:livocal/shared/services/profile_privacy.dart';
import 'package:livocal/shared/services/crash_reporting.dart';
import 'package:livocal/features/freelancer/services/reminder_service.dart';
import 'package:path_provider/path_provider.dart';
import 'package:livocal/shared/utils/app_lock_state.dart';
import 'package:livocal/shared/utils/secure_pin_service.dart';
import 'package:livocal/shared/utils/shared_pref.dart';

final authControllerProvider = Provider((ref) {
  return AuthController(ref: ref);
});

final verificationCodeProvider = StateProvider<String>((ref) => '');

class AuthController {
  final Ref ref;
  final FirebaseAuthRepository authRepository;

  AuthController({required this.ref})
      : authRepository = ref.watch(authRepositoryProvider);

  Future<bool> verifyOtp(
    String verificationID,
    String smsCode,
  ) async {
    return await authRepository.verifyOtp(
      verificationID,
      smsCode,
    );
  }

  Future<bool> verifyTwoFactor(String challengeId, String code) async {
    return await authRepository.verifyTwoFactor(challengeId, code);
  }

  Future<PasswordLoginOutcome> loginWithPassword({
    required String phone,
    required String password,
  }) {
    return authRepository.loginWithPassword(phone: phone, password: password);
  }

  Future<bool> setPassword(String password) {
    return authRepository.setPassword(password);
  }

  Future<bool> changePassword({
    required String currentPassword,
    required String newPassword,
  }) {
    return authRepository.changePassword(
      currentPassword: currentPassword,
      newPassword: newPassword,
    );
  }

  Future<void> sendVerificationCode(
    BuildContext context,
    String phoneNumber,
    void Function(String code) onCodeSent,
  ) async {
    await authRepository.signInWithPhone(
      context,
      ref,
      phoneNumber,
      onCodeSent,
    );
  }

  Future<User> saveUserData(
    BuildContext context,
    WidgetRef ref,
    String username,
    Phone phone,
    File? avatar,
  ) async {
    String uid = authRepository.auth.currentUser?.uid ?? 'user_${phone.number}';
    String avatarUrl =
        'https://en.gravatar.com/userimage/238463648/8cc16f6f5423605920569a634fd097eb.jpeg?size=256';

    if (avatar != null) {
      try {
        avatarUrl = await ImageUploadService.upload(
          XFile(avatar.path),
          folder: 'profiles',
        );
      } catch (e) {
        debugPrint('[AuthService] Avatar upload error for $uid: $e');
      }
    }

    final isExplicit = CallRepository.hasExplicitLanguage();
    final user = User(
      id: uid,
      name: username,
      avatarUrl: avatarUrl,
      phone: phone,
      activityStatus: UserActivityStatus.online,
      spokenLanguage: CallRepository.getMyLanguageCode(),
      hasExplicitSpokenLanguage: isExplicit,
    );

    try {
      await authRepository.registerUser(ProfilePrivacy.publicMap(user));
    } catch (e) {
      debugPrint('[AuthService] registerUser failed in Firestore: $e');
      rethrow;
    }
    return user;
  }

  static Future<void> logout({
    required BuildContext context,
    required WidgetRef ref,
    required String userId,
  }) async {
    final savedFcmToken = SharedPref.instance.getString('fcmToken');
    try {
      ref.read(firebaseFirestoreRepositoryProvider).setActivityStatus(
            userId: userId,
            statusValue: UserActivityStatus.offline.value,
          );
    } catch (e) {
      debugPrint('Logout setActivityStatus error: $e');
    }

    if (savedFcmToken != null && savedFcmToken.isNotEmpty) {
      try {
        await ref
            .read(firebaseFirestoreRepositoryProvider)
            .removeFcmToken(savedFcmToken);
      } catch (e) {
        debugPrint('Logout removeFcmToken error: $e');
      }
    }

    try {
      await IsarDb.clearAll();
    } catch (e) {
      debugPrint('Logout IsarDb.clearAll error: $e');
    }

    try {
      await ReminderService.cancelAll();
    } catch (e) {
      debugPrint('Logout reminder cancel error: $e');
    }

    try {
      await RoomTokenStore.clearAll();
      await GeminiLiveTranslator.clearSavedApiKey();
    } catch (e) {
      debugPrint('Logout room token clear error: $e');
    }

    try {
      await SharedPref.instance.clear();
    } catch (e) {
      debugPrint('Logout SharedPref clear error: $e');
    }

    try {
      await SecurePinService.wipe();
    } catch (e) {
      debugPrint('Logout SecurePinService.wipe error: $e');
    }
    AppLockState.clearUnlockGrace();
    AppLockState.setTwoStepEnabled(false);
    CrashReporting.clearUser();

    try {
      final docsDir = await getApplicationDocumentsDirectory();
      final mediaDir = Directory('${docsDir.path}/media');
      if (await mediaDir.exists()) {
        for (final entity in mediaDir.listSync(followLinks: false)) {
          try {
            entity.deleteSync(recursive: true);
          } catch (_) {}
        }
      }
    } catch (e) {
      debugPrint('Logout media dir clear error: $e');
    }

    try {
      final tempDir = await getTemporaryDirectory();
      if (await tempDir.exists()) {
        final entities = tempDir.listSync(recursive: true, followLinks: false);
        for (final entity in entities) {
          if (entity is File) {
            try {
              entity.deleteSync();
            } catch (_) {}
          }
        }
      }
    } catch (e) {
      debugPrint('Logout tempDir clear error: $e');
    }

    try {
      await FirebaseFirestore.instance.terminate();
      await FirebaseFirestore.instance.clearPersistence();
    } catch (e) {
      debugPrint('Logout Firestore cache clear error: $e');
    }

    try {
      await ref.read(pushNotificationsRepoProvider).dispose();
    } catch (e) {
      debugPrint('Logout push listener dispose error: $e');
    }

    try {
      await FirebaseMessaging.instance.deleteToken();
    } catch (e) {
      debugPrint('Logout FCM token delete error: $e');
    }

    try {
      await FirebaseAuth.instance.signOut();
    } catch (e) {
      debugPrint('Logout FirebaseAuth.signOut error: $e');
    }

    if (!context.mounted) return;
    Navigator.of(context).pushAndRemoveUntil(
      MaterialPageRoute(
        builder: (context) => const WelcomePage(),
      ),
      (route) => false,
    );
  }

  /// Full account erasure. The backend performs the cascade (Storage,
  /// Firestore collections/subcollections, then Firebase Auth) with Admin SDK
  /// privileges, so wallet/payment PII and media cannot be left behind.
  ///
  /// Returns `true` only after the server confirmed deletion. On any failure
  /// the local session is kept so the user can safely retry.
  static Future<bool> deleteAccount({
    required BuildContext context,
    required WidgetRef ref,
    required String userId,
    String currentPassword = '',
  }) async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) {
      if (context.mounted) {
        showSnackBar(
          context: context,
          content: AppStrings.current('notSignedIn'),
          type: SnacBarType.error,
        );
      }
      return false;
    }

    try {
      final idToken = await user.getIdToken(true);
      final response = await http
          .post(
            Uri.parse(AppConfig.accountDeleteUrl),
            headers: await AppCheckService.withAppCheck({
              'Content-Type': 'application/json',
              'Authorization': 'Bearer $idToken',
            }),
            body: jsonEncode({
              'confirm': 'DELETE',
              if (currentPassword.isNotEmpty)
                'currentPassword': currentPassword,
              if (currentPassword.isNotEmpty) 'totpCode': currentPassword,
            }),
          )
          .timeout(const Duration(seconds: 60));

      if (response.statusCode != 200) {
        debugPrint(
          '[AuthController] deleteAccount failed (${response.statusCode}): ${response.body}',
        );
        if (context.mounted) {
          if (response.statusCode == 401 || response.statusCode == 403) {
            String code = 'REAUTH_REQUIRED';
            try {
              final data = jsonDecode(response.body) as Map<String, dynamic>;
              code = (data['error'] as String?) ?? code;
            } catch (_) {}
            final key = code == 'SET_PASSWORD_REQUIRED'
                ? 'setPasswordRequired'
                : code == 'INVALID_REAUTH'
                    ? 'reauthInvalid'
                    : 'reauthRequired';
            showSnackBar(
              context: context,
              content: AppStrings.current(key),
              type: SnacBarType.error,
            );
          } else {
            showSnackBar(
              context: context,
              content:
                  AppStrings.current('accountDeletionFailed'),
              type: SnacBarType.error,
            );
          }
        }
        return false;
      }
    } catch (e) {
      debugPrint('[AuthController] deleteAccount network error: $e');
      if (context.mounted) {
        showSnackBar(
          context: context,
          content:
              AppStrings.current('accountDeletionFailed'),
          type: SnacBarType.error,
        );
      }
      return false;
    }

    if (context.mounted) {
      await logout(
        context: context,
        ref: ref,
        userId: userId,
      );
    }
    return true;
  }
}
