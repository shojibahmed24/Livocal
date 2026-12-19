import 'package:livocal/features/calls/models/call_language.dart';
import 'package:livocal/features/calls/services/translation_capabilities.dart';

/// Whether two different language families can both be translated by the
/// active provider.
bool canTranslatePair(
  String langA,
  String langB, {
  bool Function(String)? supports,
}) {
  if (CallLanguageRegistry.isSameLanguageFamily(langA, langB)) return false;
  final check = supports ?? TranslationCapabilities.instance.supports;
  return check(langA) && check(langB);
}

/// Whether a call should connect with live translation enabled.
bool shouldTranslateCall({
  required bool requested,
  required String myLang,
  required String peerLang,
  bool Function(String)? supports,
}) {
  return requested && canTranslatePair(myLang, peerLang, supports: supports);
}
