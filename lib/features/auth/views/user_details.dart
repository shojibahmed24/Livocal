import 'package:livocal/features/calls/repositories/call_repository.dart';
import 'package:livocal/features/calls/models/call_language.dart';
import 'package:livocal/features/calls/services/translation_capabilities.dart';
import 'package:livocal/features/calls/views/widgets/language_picker_sheet.dart';
import 'package:livocal/theme/app_colors.dart';
import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_keyboard_visibility/flutter_keyboard_visibility.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:livocal/features/auth/controllers/user_details_controller.dart';
import 'package:livocal/shared/utils/app_localizations.dart';
import 'package:livocal/shared/utils/shared_pref.dart';
import 'package:livocal/shared/widgets/bottom_inset.dart';

import 'package:livocal/shared/widgets/buttons.dart';
import 'package:livocal/shared/widgets/emoji_picker.dart';
import 'package:livocal/theme/color_theme.dart';
import 'package:livocal/theme/theme.dart';

import '../../../shared/models/user.dart';

class UserProfileCreationPage extends ConsumerStatefulWidget {
  const UserProfileCreationPage({
    super.key,
    required this.phone,
  });

  final Phone phone;

  @override
  ConsumerState<UserProfileCreationPage> createState() =>
      _UserProfileCreationPageState();
}

class _UserProfileCreationPageState
    extends ConsumerState<UserProfileCreationPage> {
  File? userImg;
  double keyboardHeight =
      SharedPref.instance.getDouble('keyboardHeight') ?? 300.0;
  bool showEmojiPicker = false;
  bool isKeyboardVisible = false;
  late final StreamSubscription<bool> _keyboardSubscription;
  final _focusNode = FocusNode();
  String _accountType = 'freelancer';
  bool _ageConfirmed = false;
  bool _languageConfirmed = CallRepository.hasExplicitLanguage();

  Future<void> _openSpokenLanguagePicker() async {
    await TranslationCapabilities.instance.refresh();
    if (!mounted) return;
    final currentCode = CallRepository.getMyLanguageCode();
    final unsupportedCodes = <String>{
      for (final language in CallLanguageRegistry.allLanguages)
        if (!TranslationCapabilities.instance.supports(language.code))
          language.code,
    };
    final picked = await showUniversalLanguagePicker(
      context,
      title: AppStrings.tr(ref, 'selectYourSpokenLanguage'),
      selectedCode: currentCode,
      languages: CallLanguageRegistry.allLanguages,
      unsupportedCodes: unsupportedCodes,
    );
    if (picked == null) return;
    final synced = await CallRepository.setMyLanguageCode(
      picked.code,
      isExplicit: true,
    );
    if (!mounted) return;
    setState(() => _languageConfirmed = true);
    if (!synced) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            AppStrings.tr(ref, 'languagePreferenceSavedLocally'),
          ),
          duration: const Duration(seconds: 3),
        ),
      );
    }
  }

  @override
  void initState() {
    _keyboardSubscription =
        KeyboardVisibilityController().onChange.listen((isVisible) async {
      isKeyboardVisible = isVisible;
      if (isVisible) {
        showEmojiPicker = false;
      }
      setState(() {});
    });
    ref.read(userDetailsControllerProvider.notifier).init();
    super.initState();
  }

  void switchKeyboards() async {
    if (!showEmojiPicker && !isKeyboardVisible) {
      setState(() => showEmojiPicker = true);
    } else if (showEmojiPicker) {
      _focusNode.requestFocus();
      SystemChannels.textInput.invokeMethod('TextInput.show');
      Future.delayed(const Duration(milliseconds: 500), () {
        setState(() => showEmojiPicker = false);
      });
    } else if (isKeyboardVisible) {
      SystemChannels.textInput.invokeMethod('TextInput.hide');
      setState(() => showEmojiPicker = true);
    }
  }

  void showImageSources(BuildContext context) {
    final colorTheme = Theme.of(context).custom.colorTheme;

    showModalBottomSheet(
      context: context,
      backgroundColor: Theme.of(context).brightness == Brightness.dark
          ? colorTheme.appBarColor
          : colorTheme.backgroundColor,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.only(
          topLeft: Radius.circular(12.0),
          topRight: Radius.circular(12.0),
        ),
      ),
      elevation: 8.0,
      builder: (context) {
        return Padding(
          padding: const EdgeInsets.all(24.0),
          child: SizedBox(
            height: 0.20 * MediaQuery.of(context).size.height,
            child: Column(
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(AppStrings.tr(ref, 'profilePhoto')),
                    if (userImg != null) ...[
                      GestureDetector(
                        onTap: () => ref
                            .read(userDetailsControllerProvider.notifier)
                            .deleteImage(context),
                        child: Icon(
                          Icons.delete,
                          color: Theme.of(context).brightness == Brightness.dark
                              ? colorTheme.iconColor
                              : colorTheme.greyColor,
                        ),
                      )
                    ],
                  ],
                ),
                const SizedBox(
                  height: 16.0,
                ),
                Row(
                  children: [
                    InkWell(
                      onTap: () {
                        ref
                            .read(userDetailsControllerProvider.notifier)
                            .setImageFromCamera(context);
                      },
                      child: Column(
                        children: [
                          Container(
                            width: 50.0,
                            height: 50.0,
                            decoration: BoxDecoration(
                              borderRadius: BorderRadius.circular(50.0),
                              border: Border.all(
                                width: 1.0,
                                color: colorTheme.greyColor,
                              ),
                            ),
                            child: Icon(
                              Icons.camera_alt,
                              color: colorTheme.greenColor,
                            ),
                          ),
                          const SizedBox(
                            height: 8.0,
                          ),
                          Text(
                            AppStrings.tr(ref, 'camera'),
                            style: Theme.of(context).textTheme.bodySmall,
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(
                      width: 24.0,
                    ),
                    InkWell(
                      onTap: () async {
                        await ref
                            .read(userDetailsControllerProvider.notifier)
                            .setImageFromGallery(context);

                        if (!context.mounted) return;
                        Navigator.pop(context);
                      },
                      child: Column(
                        children: [
                          Container(
                            width: 50.0,
                            height: 50.0,
                            decoration: BoxDecoration(
                              borderRadius: BorderRadius.circular(50.0),
                              border: Border.all(
                                width: 1.0,
                                color: colorTheme.greyColor,
                              ),
                            ),
                            child: Icon(
                              Icons.photo_size_select_actual,
                              color: colorTheme.greenColor,
                            ),
                          ),
                          const SizedBox(
                            height: 8.0,
                          ),
                          Text(
                            AppStrings.tr(ref, 'gallery'),
                            style: Theme.of(context).textTheme.bodySmall,
                          ),
                        ],
                      ),
                    )
                  ],
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  @override
  void dispose() {
    _focusNode.dispose();
    _keyboardSubscription.cancel();
    super.dispose();
  }

  Widget _accountTypeChip(String value, String label) {
    final selected = _accountType == value;
    return ChoiceChip(
      label: Text(
        label,
        style: TextStyle(
          fontSize: 12,
          color: selected ? Colors.white : null,
          fontWeight: selected ? FontWeight.w600 : FontWeight.normal,
        ),
      ),
      selected: selected,
      selectedColor: AppColors.primary,
      onSelected: (_) => setState(() => _accountType = value),
    );
  }

  @override
  Widget build(BuildContext context) {
    userImg = ref.watch(userDetailsControllerProvider);
    final colorTheme = Theme.of(context).custom.colorTheme;

    return Scaffold(
      resizeToAvoidBottomInset: false,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        scrolledUnderElevation: 0,
        iconTheme: IconThemeData(
          color: Theme.of(context).brightness == Brightness.dark
              ? Colors.white
              : AppColors.lightIcon,
        ),
        actionsIconTheme: IconThemeData(
          color: Theme.of(context).brightness == Brightness.dark
              ? Colors.white
              : AppColors.lightIcon,
        ),
        title: Text(
          AppStrings.tr(ref, 'profileInfo'),
          style: TextStyle(
            color: Theme.of(context).brightness == Brightness.dark
                ? AppColors.darkTextPrimary
                : AppColors.lightTextPrimary,
            fontWeight: FontWeight.bold,
          ),
        ),
        centerTitle: true,
        systemOverlayStyle: SystemUiOverlayStyle(
          statusBarColor: colorTheme.statusBarColor,
          statusBarIconBrightness:
              Theme.of(context).brightness == Brightness.dark
                  ? Brightness.light
                  : Brightness.dark,
          systemNavigationBarColor: colorTheme.navigationBarColor,
          systemNavigationBarDividerColor: colorTheme.navigationBarColor,
        ),
        actions: [
          Icon(
            Icons.more_vert_rounded,
            color: Theme.of(context).brightness == Brightness.dark
                ? Colors.white
                : AppColors.lightIcon,
          ),
          const SizedBox(width: 16)
        ],
      ),
      body: Theme(
        data: Theme.of(context).copyWith(
          iconTheme: IconThemeData(
              color: Theme.of(context).brightness == Brightness.light
                  ? colorTheme.greyColor
                  : colorTheme.iconColor),
        ),
        child: AvoidBottomInset(
          conditions: [showEmojiPicker],
          offstage: Offstage(
            offstage: !showEmojiPicker,
            child: CustomEmojiPicker(
              textController: ref
                  .read(userDetailsControllerProvider.notifier)
                  .usernameController,
            ),
          ),
          child: SingleChildScrollView(
            child: Column(
              children: [
                const SizedBox(height: 12.0),
                Text(
                  AppStrings.tr(ref, 'namePrompt'),
                  style: TextStyle(color: colorTheme.greyColor),
                  textAlign: TextAlign.center,
                ),
                const SizedBox(
                  height: 24.0,
                ),
                GestureDetector(
                  onTap: () => showImageSources(context),
                  child: CircleAvatar(
                    radius: 60,
                    backgroundImage:
                        userImg != null ? FileImage(userImg!) : null,
                    backgroundColor: colorTheme.appBarColor,
                    child: userImg == null
                        ? Icon(Icons.add_a_photo, color: colorTheme.iconColor)
                        : null,
                  ),
                ),
                const SizedBox(
                  height: 4.0,
                ),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16.0),
                  child: Row(
                    children: [
                      Expanded(
                        child: TextField(
                          onChanged: (value) {},
                          focusNode: _focusNode,
                          controller: ref
                              .read(userDetailsControllerProvider.notifier)
                              .usernameController,
                          autofocus: true,
                          style: TextStyle(
                            color: colorTheme.textColor1,
                          ),
                          cursorColor: colorTheme.greenColor,
                          decoration: InputDecoration(
                            hintText: AppStrings.tr(ref, 'typeYourName'),
                            hintStyle: Theme.of(context)
                                .textTheme
                                .bodyLarge!
                                .copyWith(color: colorTheme.greyColor),
                            enabledBorder: UnderlineInputBorder(
                              borderSide: BorderSide(
                                color: colorTheme.greenColor,
                                width: 1,
                              ),
                            ),
                            focusedBorder: UnderlineInputBorder(
                              borderSide: BorderSide(
                                color: colorTheme.greenColor,
                                width: 2,
                              ),
                            ),
                          ),
                        ),
                      ),
                      GestureDetector(
                        onTap: switchKeyboards,
                        child: Icon(
                          !showEmojiPicker
                              ? Icons.emoji_emotions
                              : Icons.keyboard,
                          size: 24.0,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 24.0),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 24.0),
                  child: InkWell(
                    borderRadius: BorderRadius.circular(12),
                    onTap: _openSpokenLanguagePicker,
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 16, vertical: 12),
                      decoration: BoxDecoration(
                        color: Theme.of(context).brightness == Brightness.dark
                            ? const Color(0xFF16203A)
                            : AppColors.lightSurfaceContainer,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(
                          color: colorTheme.greenColor.withValues(alpha: 0.5),
                        ),
                      ),
                      child: Row(
                        children: [
                          const Icon(Icons.language_rounded,
                              color: AppColors.primary, size: 22),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  AppStrings.tr(ref, 'yourSpokenLanguage'),
                                  style: const TextStyle(
                                      fontSize: 11, color: Colors.grey),
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  CallLanguageRegistry.fromCode(
                                          CallRepository.getMyLanguageCode())
                                      .displayLabel,
                                  style: const TextStyle(
                                      fontWeight: FontWeight.bold,
                                      fontSize: 13.5),
                                ),
                                const SizedBox(height: 3),
                                Text(
                                  AppStrings.tr(ref, 'spokenLanguageHint'),
                                  style: const TextStyle(
                                    fontSize: 10,
                                    color: Colors.grey,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          const Icon(Icons.arrow_drop_down, color: Colors.grey),
                        ],
                      ),
                    ),
                  ),
                ),
                const SizedBox(height: 24.0),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 24.0),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        AppStrings.tr(ref, 'howUseLivocal'),
                        style:
                            const TextStyle(fontSize: 11, color: Colors.grey),
                      ),
                      const SizedBox(height: 8),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          _accountTypeChip(
                            'freelancer',
                            AppStrings.tr(ref, 'iOfferServices'),
                          ),
                          _accountTypeChip(
                            'buyer',
                            AppStrings.tr(ref, 'iHireFreelancers'),
                          ),
                          _accountTypeChip(
                            'both',
                            AppStrings.tr(ref, 'both'),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 24.0),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 24.0),
                  child: CheckboxListTile(
                    value: _ageConfirmed,
                    onChanged: (value) =>
                        setState(() => _ageConfirmed = value ?? false),
                    title: Text(
                      AppStrings.tr(ref, 'ageConfirmation'),
                      style: const TextStyle(fontSize: 12),
                    ),
                    controlAffinity: ListTileControlAffinity.leading,
                    contentPadding: EdgeInsets.zero,
                    dense: true,
                  ),
                ),
                const SizedBox(height: 8.0),
                Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 80,
                    vertical: 20,
                  ),
                  child: Opacity(
                    opacity: (_ageConfirmed && _languageConfirmed) ? 1 : 0.5,
                    child: GreenElevatedButton(
                      onPressed: () {
                        if (!_ageConfirmed) return;
                        if (!_languageConfirmed) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            SnackBar(
                              content: Text(
                                AppStrings.tr(ref, 'spokenLanguageRequired'),
                              ),
                            ),
                          );
                          _openSpokenLanguagePicker();
                          return;
                        }
                        ref
                            .read(userDetailsControllerProvider.notifier)
                            .onNextBtnPressed(
                              context,
                              ref,
                              widget.phone,
                              accountType: _accountType,
                            );
                      },
                      text: AppStrings.tr(ref, 'next'),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
