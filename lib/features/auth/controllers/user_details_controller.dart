import 'dart:async';
import 'dart:io';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/legacy.dart';
import 'package:flutter_timezone/flutter_timezone.dart';
import 'package:livocal/features/auth/domain/auth_service.dart';
import 'package:livocal/features/auth/views/create_password.dart';
import 'package:livocal/features/calls/repositories/call_repository.dart';
import 'package:livocal/shared/utils/app_localizations.dart';

import 'package:livocal/shared/models/user.dart';
import 'package:livocal/shared/utils/abc.dart';
import 'package:livocal/shared/utils/app_dialog.dart';
import 'package:livocal/shared/utils/attachment_utils.dart';
// import 'package:livocal/shared/widgets/emoji_picker.dart';
import 'package:livocal/shared/widgets/gallery.dart';
import 'package:livocal/theme/app_colors.dart';

import '../../../shared/repositories/compression_service.dart';

final userDetailsControllerProvider =
    StateNotifierProvider.autoDispose<UserDetailsController, File?>(
        (ref) => UserDetailsController(ref));

class UserDetailsController extends StateNotifier<File?> {
  UserDetailsController(this.ref) : super(null);

  final Ref ref;
  late final TextEditingController _usernameController;

  String _t(String key) =>
      AppStrings.get(key, ref.read(appLocaleProvider).languageCode);

  void init() {
    SystemChrome.setPreferredOrientations([DeviceOrientation.portraitUp]);

    _usernameController = TextEditingController();
    // ref
    //     .read(emojiPickerControllerProvider.notifier)
    //     .init(keyboardVisibility: true);
  }

  @override
  void dispose() {
    SystemChrome.setPreferredOrientations([
      DeviceOrientation.landscapeRight,
      DeviceOrientation.landscapeLeft,
      DeviceOrientation.portraitUp,
      DeviceOrientation.portraitDown,
    ]);

    _usernameController.dispose();
    super.dispose();
  }

  TextEditingController get usernameController => _usernameController;

  void deleteImage(BuildContext context) {
    state = null;
    Navigator.of(context).pop();
  }

  void setImageFromCamera(BuildContext context) async {
    final image = await capturePhoto();
    if (image == null) return;
    state = await CompressionService.compressImage(image);
  }

  Future<void> setImageFromGallery(BuildContext context) async {
    if (Platform.isAndroid) {
      final file = await Navigator.of(context).push(MaterialPageRoute(
        builder: (context) => Gallery(
          title: _t('pickPhotoTitle'),
          returnFiles: true,
        ),
        settings: const RouteSettings(name: "/gallery"),
      ));

      state = await CompressionService.compressImage(file);
      return;
    }

    final image = await pickImageFromGallery();
    if (image == null) return;
    state = await CompressionService.compressImage(image);
  }

  void onNextBtnPressed(
    BuildContext context,
    WidgetRef ref,
    Phone phone, {
    String accountType = 'freelancer',
  }) async {
    bool internetConnActive = await isConnected();

    final username = ref
        .read(userDetailsControllerProvider.notifier)
        .usernameController
        .text;

    String errorMsg = '';
    if (username.isEmpty) {
      errorMsg = 'Please type your name';
    } else if (!internetConnActive) {
      errorMsg = 'Unable to connect. Please check your '
          'internet connection and try again';
    }

    if (!mounted) return;

    if (errorMsg.isNotEmpty) {
      return showAppDialog(
        context: context,
        title: _t('networkErrorTitle'),
        icon: Icons.wifi_off_rounded,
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

    if (!CallRepository.hasExplicitLanguage()) {
      return showAppDialog(
        context: context,
        title: _t('languageRequiredTitle'),
        icon: Icons.translate_rounded,
        iconColor: AppColors.primary,
        contentText: AppStrings.tr(ref, 'spokenLanguageRequired'),
        actions: [
          AppDialogAction(
            label: 'OK',
            isPrimary: true,
            onPressed: () => Navigator.of(context).pop(),
          ),
        ],
      );
    }

    final authController = ref.read(authControllerProvider);

    showAppDialog(
      context: context,
      barrierDismissible: false,
      content: FutureBuilder<User>(
        future: authController
            .saveUserData(
          context,
          ref,
          username,
          phone,
          state,
        )
            .then((user) async {
          try {
            String timezone = 'UTC';
            try {
              final info = await FlutterTimezone.getLocalTimezone();
              timezone = info.identifier;
            } catch (_) {}
            await FirebaseFirestore.instance
                .collection('users')
                .doc(user.id)
                .set({
              'accountType': accountType,
              'timezone': timezone,
            }, SetOptions(merge: true));
          } catch (e) {
            debugPrint('[UserDetails] accountType save error: $e');
          }
          return user;
        }),
        builder: (context, snapshot) {
          String? text;
          Widget? widget;

          if (snapshot.hasData) {
            text = 'You\'re all set!';
            widget = const Icon(
              Icons.check_circle,
              color: AppColors.primary,
              size: 38.0,
            );

            Future.delayed(const Duration(seconds: 2), () {
              Navigator.of(context).pushAndRemoveUntil(
                MaterialPageRoute(
                  builder: (context) => CreatePasswordPage(
                    user: snapshot.data!,
                  ),
                ),
                (route) => false,
              );
            });
          } else if (snapshot.hasError) {
            text = AppStrings.current('networkErrorTitle');
            widget = const Icon(
              Icons.cancel,
              color: Color(0xFFE53935),
              size: 38.0,
            );

            Future.delayed(const Duration(seconds: 2), () {
              Navigator.of(context).pop();
            });
          }

          final isDark = Theme.of(context).brightness == Brightness.dark;
          return Row(
            children: [
              widget ??
                  const CircularProgressIndicator(
                    color: AppColors.primary,
                  ),
              const SizedBox(width: 24.0),
              Expanded(
                child: Text(
                  text ?? 'Connecting...',
                  style: TextStyle(
                    fontSize: 16.0,
                    fontWeight: FontWeight.w500,
                    color: isDark
                        ? AppColors.darkTextPrimary
                        : AppColors.lightTextPrimary,
                  ),
                ),
              ),
            ],
          );
        },
      ),
    );
  }
}
