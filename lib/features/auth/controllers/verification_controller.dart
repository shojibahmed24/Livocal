import 'dart:async';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart' as fba;
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/legacy.dart';
import 'package:livocal/features/auth/data/repositories/auth_repository.dart';
import 'package:livocal/features/auth/domain/auth_service.dart';
import 'package:livocal/features/auth/views/auth_complete.dart';
import 'package:livocal/features/auth/views/create_password.dart';
import 'package:livocal/features/auth/views/two_factor_challenge_screen.dart';
import 'package:livocal/features/auth/views/user_details.dart';
import 'package:livocal/shared/utils/app_dialog.dart';
import 'package:livocal/shared/utils/app_localizations.dart';
import 'package:livocal/shared/utils/user_error.dart';
import 'package:livocal/shared/utils/shared_pref.dart';
import 'package:livocal/shared/utils/snackbars.dart';

import '../../../shared/models/user.dart';

const _resendFactor = 5;
const _resendInitial = 60;

final resendTimerControllerProvider =
    StateNotifierProvider.autoDispose<ResendTimerController, int>(
  (ref) => ResendTimerController(ref),
);

class ResendTimerController extends StateNotifier<int> {
  ResendTimerController(this.ref) : super(_resendInitial);

  Ref ref;
  int _resendCount = 1;
  Timer _resendTimer = Timer(Duration.zero, () {});
  int get resendCount => _resendCount;

  @override
  void dispose() {
    if (_resendTimer.isActive) {
      _resendTimer.cancel();
    }
    super.dispose();
  }

  bool get isTimerActive => _resendTimer.isActive;

  void updateTimer([bool saveTimestamp = true]) {
    _resendTimer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (state == 0) {
        timer.cancel();
        state = _resendCount * _resendInitial * _resendFactor;
      } else {
        state -= 1;
      }
    });

    if (saveTimestamp) {
      SharedPref.instance
        ..setInt('resendTime', state)
        ..setString(
          'resendTimestamp',
          DateTime.now().millisecondsSinceEpoch.toString(),
        );

      _resendCount++;
    }
  }

  void setState(int time) {
    state = time;
  }

  void setCount(int count) {
    _resendCount = count;
  }
}

final otpErrorProvider = StateProvider<String?>((ref) => null);

final verificationControllerProvider = Provider<VerificationController>(
  (ref) => VerificationController(ref),
);

class VerificationController {
  VerificationController(this.ref);

  Ref ref;
  String _verificationCode = '';

  String _t(String key, {Map<String, String>? args}) {
    return AppStrings.get(
      key,
      ref.read(appLocaleProvider).languageCode,
      args: args,
    );
  }

  void init(BuildContext context, String phoneNumber) async {
    ref.read(otpErrorProvider.notifier).state = null;
    final resendTime = SharedPref.instance.getInt('resendTime');
    final resendTimestamp =
        int.parse(SharedPref.instance.getString('resendTimestamp') ?? '0') ~/
            1000;
    final elapsedTime =
        DateTime.now().millisecondsSinceEpoch ~/ 1000 - resendTimestamp;
    final remainingTime = (resendTime ?? 0) - elapsedTime;

    if (resendTime == null || remainingTime < 1 || _verificationCode.isEmpty) {
      if (resendTime != null && elapsedTime < 3600) {
        int count = resendTime ~/ (_resendFactor * _resendInitial) + 1;

        ref.read(resendTimerControllerProvider.notifier)
          ..setCount(count)
          ..setState(count * _resendFactor * _resendInitial);
      } else {
        ref.read(resendTimerControllerProvider.notifier)
          ..setCount(1)
          ..setState(_resendInitial);
      }

      await sendVerificationCode(context, phoneNumber);
      return;
    }

    int count = resendTime ~/ (_resendFactor * _resendInitial) + 1;

    ref.read(resendTimerControllerProvider.notifier)
      ..setState(remainingTime)
      ..setCount(count)
      ..updateTimer(false);
  }

  void updateVerificationCode(String verificationCode) {
    _verificationCode = verificationCode;
    ref.read(otpErrorProvider.notifier).state = null;
    ref.read(resendTimerControllerProvider.notifier).updateTimer();
  }

  void onResendPressed(BuildContext context, String phoneNumber) async {
    ref.read(otpErrorProvider.notifier).state = null;
    await sendVerificationCode(context, phoneNumber);
  }

  Future<void> sendVerificationCode(
    BuildContext context,
    String phoneNumber,
  ) async {
    showAppProgressDialog(
      context: context,
      message: _t('requestingVerification'),
    );

    try {
      final authController = ref.read(authControllerProvider);
      await authController.sendVerificationCode(
        context,
        phoneNumber,
        (code) {
          updateVerificationCode(code);
        },
      );
    } catch (e) {
      if (context.mounted) {
        Navigator.of(context, rootNavigator: true).pop();
        showSnackBar(
          context: context,
          content: _t('oopsError', args: {
            'error': friendlyError(e, fallback: _t('couldNotSendCode')),
          }),
          type: SnacBarType.error,
        );
      }
    }
  }

  void onFilled(
    BuildContext context,
    String smsCode,
    Phone phone, {
    bool resetPassword = false,
  }) async {
    final authController = ref.read(authControllerProvider);

    if (_verificationCode.isEmpty) {
      ref.read(otpErrorProvider.notifier).state =
          _t('verificationSessionMissing');
      showSnackBar(
        context: context,
        content: _t('verificationSessionMissing'),
        type: SnacBarType.error,
      );
      return;
    }

    showAppProgressDialog(
      context: context,
      message: _t('verifyingOtp'),
    );

    try {
      var success = await authController.verifyOtp(
        _verificationCode,
        smsCode,
      );
      final challengeId = FirebaseAuthRepository.pendingTwoFactorChallengeId;
      final challengePhone = FirebaseAuthRepository.pendingTwoFactorPhone ??
          phone.getFormattedNumber();

      if (context.mounted) {
        Navigator.of(context, rootNavigator: true).pop();
      }

      if (!success && challengeId != null && challengeId.isNotEmpty) {
        if (!context.mounted) return;
        success = await Navigator.of(context).push<bool>(
              MaterialPageRoute(
                builder: (_) => TwoFactorChallengeScreen(
                  challengeId: challengeId,
                  phone: challengePhone,
                ),
              ),
            ) ??
            false;
      }

      if (success) {
        SharedPref.instance.setInt('resendTime', 0);
        final isNewUser =
            SharedPref.instance.getBool('otp_is_new_user') ?? true;

        if (!isNewUser) {
          final uid = fba.FirebaseAuth.instance.currentUser?.uid;
          if (uid != null) {
            try {
              final doc = await FirebaseFirestore.instance
                  .collection('users')
                  .doc(uid)
                  .get();
              if (doc.exists) {
                final data = Map<String, dynamic>.from(doc.data() ?? {});
                data['id'] = uid;
                data['phone'] = phone.toMap();
                data['name'] = data['name'] ?? phone.formattedNumber;
                data['avatarUrl'] = data['avatarUrl'] ?? '';
                data['activityStatus'] = data['activityStatus'] ?? 'Offline';
                final user = User.fromMap(data);
                final hasPassword =
                    SharedPref.instance.getBool('otp_has_password') ?? false;
                if (context.mounted) {
                  final Widget next;
                  if (resetPassword) {
                    next = CreatePasswordPage(
                      user: user,
                      isReset: true,
                    );
                  } else if (!hasPassword) {
                    // One-time migration for accounts created before passwords
                    // existed. They may skip, but then SMS login continues.
                    next = CreatePasswordPage(
                      user: user,
                      allowSkip: true,
                    );
                  } else {
                    next = AuthCompletePage(user: user);
                  }
                  Navigator.of(context).pushAndRemoveUntil(
                    MaterialPageRoute(
                      builder: (context) => next,
                    ),
                    (route) => false,
                  );
                }
                return;
              }
            } catch (e) {
              debugPrint(
                  '[VerificationController] existing user load error: $e');
            }
          }
        }

        if (context.mounted) {
          Navigator.of(context).pushAndRemoveUntil(
            MaterialPageRoute(
              builder: (context) => UserProfileCreationPage(phone: phone),
            ),
            (route) => false,
          );
        }
      } else {
        ref.read(otpErrorProvider.notifier).state = _t('invalidOtp');
        if (context.mounted) {
          showSnackBar(
            context: context,
            content: _t('invalidOtp'),
            type: SnacBarType.error,
          );
        }
      }
    } catch (e) {
      if (context.mounted) {
        Navigator.of(context, rootNavigator: true).pop();
      }
      final safeError = friendlyError(
        e,
        fallback: _t('invalidOtp'),
      );
      ref.read(otpErrorProvider.notifier).state =
          _t('verificationFailed', args: {'error': safeError});
      if (context.mounted) {
        showSnackBar(
          context: context,
          content: _t('verificationFailed', args: {'error': safeError}),
          type: SnacBarType.error,
        );
      }
    }
  }
}
