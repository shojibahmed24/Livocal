import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:livocal/features/calls/models/call_language.dart';
import 'package:livocal/features/calls/repositories/call_repository.dart';
import 'package:livocal/features/calls/services/call_translation_policy.dart';
import 'package:livocal/features/calls/services/translation_capabilities.dart';
import 'package:livocal/features/calls/views/outgoing_call_screen.dart';
import 'package:livocal/features/calls/views/widgets/spoken_language_gate.dart';
import 'package:livocal/shared/models/user.dart';
import 'package:livocal/shared/repositories/firebase_firestore.dart';
import 'package:livocal/shared/utils/app_localizations.dart';

/// Smart routing entry point for all outgoing calls.
///
/// Same language family (bn/bn-IN, zh/zh-TW) dials immediately as a free
/// direct voice call. Different languages dial immediately with automatic AI
/// translation. There is no per-call language or translation chooser.
Future<void> initiateSmartCall(
  BuildContext context,
  WidgetRef? ref, {
  required User caller,
  required User callee,
  required String calleeDisplayName,
}) async {
  await TranslationCapabilities.instance.refresh();
  if (!context.mounted) return;
  final confirmedMyLang = await ensureSpokenLanguage(context);
  if (!context.mounted || confirmedMyLang == null) return;

  var callerLangCode = confirmedMyLang;
  if (callerLangCode.isEmpty) {
    callerLangCode = 'bn';
  }

  var calleeLangCode = callee.spokenLanguage.trim();
  if (!callee.hasExplicitSpokenLanguage) {
    try {
      final fsRepo = ref != null
          ? ref.read(firebaseFirestoreRepositoryProvider)
          : ProviderScope.containerOf(context, listen: false)
              .read(firebaseFirestoreRepositoryProvider);
      final fetchedCallee = await fsRepo.getUserById(callee.id);
      if (fetchedCallee != null && fetchedCallee.hasExplicitSpokenLanguage) {
        calleeLangCode = fetchedCallee.spokenLanguage;
      } else {
        calleeLangCode =
            CallLanguageRegistry.inferLanguageFromPhone(callee.phone);
      }
    } catch (_) {
      calleeLangCode =
          CallLanguageRegistry.inferLanguageFromPhone(callee.phone);
    }
  }
  if (calleeLangCode.isEmpty) {
    calleeLangCode =
        CallLanguageRegistry.inferLanguageFromPhone(callee.phone);
  }

  callerLangCode = CallLanguageRegistry.normalizeCode(callerLangCode);
  calleeLangCode = CallLanguageRegistry.normalizeCode(calleeLangCode);

  final sameLanguage = CallLanguageRegistry.isSameLanguageFamily(
    callerLangCode,
    calleeLangCode,
  );
  final canTranslate = canTranslatePair(callerLangCode, calleeLangCode);
  final translate = canTranslate &&
      CallRepository.resolveCallTranslation(
        callerLangCode,
        calleeLangCode,
      );

  if (!sameLanguage && !canTranslate && context.mounted) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          AppStrings.ctx(context, 'translationNotSupportedForLanguage'),
        ),
      ),
    );
  }

  if (!context.mounted) return;
  Navigator.of(context).push(
    MaterialPageRoute(
      builder: (_) => OutgoingCallScreen(
        caller: caller,
        callee: callee,
        calleeDisplayName: calleeDisplayName,
        overrideMyLangCode: callerLangCode,
        overridePeerLangCode: calleeLangCode,
        initialTranslationEnabled: translate,
      ),
    ),
  );
}
