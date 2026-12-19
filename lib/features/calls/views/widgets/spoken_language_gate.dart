import 'package:flutter/material.dart';

import 'package:livocal/features/calls/models/call_language.dart';
import 'package:livocal/features/calls/repositories/call_repository.dart';
import 'package:livocal/features/calls/services/translation_capabilities.dart';
import 'package:livocal/features/calls/views/widgets/language_picker_sheet.dart';
import 'package:livocal/shared/utils/app_localizations.dart';
import 'package:livocal/theme/app_colors.dart';

/// Ensures the signed-in user has an explicit spoken language.
///
/// New users choose one at registration; existing users are prompted once
/// here. Calls are blocked until a language is selected so the automatic
/// translation promise never silently falls back to an inferred language.
/// Languages the active provider cannot translate yet remain selectable and
/// are tagged as coming soon.
Future<String?> ensureSpokenLanguage(
  BuildContext context, {
  bool showUnsupportedNotice = false,
}) async {
  if (!CallRepository.needsSpokenLanguageSetup()) {
    return CallRepository.getMyLanguageCode();
  }

  await TranslationCapabilities.instance.refresh();
  if (!context.mounted) return null;

  if (showUnsupportedNotice && CallRepository.hasExplicitLanguage()) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          AppStrings.ctx(context, 'translationNotSupportedForLanguage'),
        ),
      ),
    );
  }

  final unsupportedCodes = <String>{
    for (final language in CallLanguageRegistry.allLanguages)
      if (!TranslationCapabilities.instance.supports(language.code))
        language.code,
  };

  final picked = await showUniversalLanguagePicker(
    context,
    title: AppStrings.ctx(context, 'selectYourSpokenLanguage'),
    selectedCode: CallRepository.getMyLanguageCode(),
    languages: CallLanguageRegistry.allLanguages,
    unsupportedCodes: unsupportedCodes,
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
