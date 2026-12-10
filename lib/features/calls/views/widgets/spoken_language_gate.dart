import 'package:flutter/material.dart';

import 'package:livocal/features/calls/models/call_language.dart';
import 'package:livocal/features/calls/repositories/call_repository.dart';
import 'package:livocal/features/calls/views/widgets/language_picker_sheet.dart';
import 'package:livocal/shared/utils/app_localizations.dart';
import 'package:livocal/theme/app_colors.dart';

/// Ensures the signed-in user has an explicit, translatable spoken language.
///
/// New users choose one at registration; existing users are prompted once
/// here. Calls are blocked until a supported language is selected, so the
/// automatic translation promise never silently falls back to an inferred
/// language.
Future<String?> ensureSpokenLanguage(
  BuildContext context, {
  bool showUnsupportedNotice = false,
}) async {
  if (!CallRepository.needsSpokenLanguageSetup()) {
    return CallRepository.getMyLanguageCode();
  }

  if (showUnsupportedNotice && CallRepository.hasExplicitLanguage()) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          AppStrings.ctx(context, 'translationNotSupportedForLanguage'),
        ),
      ),
    );
  }

  final picked = await showUniversalLanguagePicker(
    context,
    title: AppStrings.ctx(context, 'selectYourSpokenLanguage'),
    selectedCode: CallRepository.getMyLanguageCode(),
    languages: CallLanguageRegistry.translatableLanguages,
  );
  if (picked == null) return null;

  await CallRepository.setMyLanguageCode(picked.code, isExplicit: true);
  if (!context.mounted) return picked.code;

  ScaffoldMessenger.of(context).showSnackBar(
    SnackBar(
      content: Text(AppStrings.ctx(context, 'spokenLanguageFutureOnly')),
      backgroundColor: AppColors.primary,
    ),
  );
  return picked.code;
}
