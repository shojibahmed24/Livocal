import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/legacy.dart';
import 'package:livocal/shared/utils/shared_pref.dart';
import 'localization/core_maps.dart' as core;
import 'localization/phase_maps.dart' as phase;
import 'localization/patch_maps.dart' as patch;

final appLocaleProvider =
    StateNotifierProvider<AppLocaleNotifier, Locale>((ref) {
  return AppLocaleNotifier();
});

class AppLocaleNotifier extends StateNotifier<Locale> {
  AppLocaleNotifier() : super(_getInitialLocale());

  static Locale _getInitialLocale() {
    try {
      final saved = SharedPref.instance.getString('app_language');
      const supported = {'en', 'bn', 'hi', 'ar', 'es', 'fr', 'de'};
      if (saved != null && supported.contains(saved)) {
        return Locale(saved);
      }
    } catch (e) {
      debugPrint('[AppLocaleNotifier] Error getting initial locale: $e');
    }
    return const Locale('en');
  }

  Future<void> setLocale(String langCode) async {
    state = Locale(langCode);
    try {
      await SharedPref.instance.setString('app_language', langCode);
    } catch (e) {
      debugPrint('[AppLocaleNotifier] Error saving locale: $e');
    }
  }
}

class AppStrings {

  static final Map<String, Map<String, String>> _mergedValues = {
    for (final entry in core.localizedValues.entries)
      entry.key: <String, String>{
        ...entry.value,
        ...?core.extraValues[entry.key],
        ...?core.playValues[entry.key],
        ...?phase.phase2Values[entry.key],
        ...core.uiDefaults,
        ...?core.uiValues[entry.key],
        ...?phase.reauthValues[entry.key],
        ...?phase.flowValues[entry.key],
        ...?phase.footerValues[entry.key],
        ...?phase.callUiValues[entry.key],
        ...?phase.translationUiValues[entry.key],
        ...?phase.hiArFixValues[entry.key],
        ...?patch.navValues[entry.key],
        ...?patch.reminderValues[entry.key],
        ...?patch.lockValues[entry.key],
      },
  };

  static String get(String key, String lang, {Map<String, String>? args}) {
    final localized = _mergedValues[lang] ?? const <String, String>{};
    String text = localized[key] ?? _mergedValues['en']?[key] ?? key;
    if (args != null) {
      args.forEach((k, v) {
        text = text.replaceAll('{$k}', v);
      });
    }
    return text;
  }

  /// Current app-language string for non-widget callers (controllers/services).
  static String current(String key, {Map<String, String>? args}) {
    String lang = 'en';
    try {
      lang = SharedPref.instance.getString('app_language') ?? 'en';
    } catch (_) {}
    return get(key, lang, args: args);
  }

  static String tr(WidgetRef ref, String key, {Map<String, String>? args}) {
    final lang = ref.watch(appLocaleProvider).languageCode;
    return get(key, lang, args: args);
  }

  static String trParams(
      WidgetRef ref, String key, Map<String, String> params) {
    String text = tr(ref, key);
    params.forEach((k, v) {
      text = text.replaceAll('{$k}', v);
    });
    return text;
  }

  static String trContext(BuildContext context, WidgetRef ref, String key) {
    final lang = ref.watch(appLocaleProvider).languageCode;
    return get(key, lang);
  }

  /// Locale-aware lookup for widgets that don't hold a `WidgetRef`.
  static String ctx(BuildContext context, String key,
      {Map<String, String>? args}) {
    return get(key, Localizations.localeOf(context).languageCode, args: args);
  }

  static List<String> get supportedLanguages =>
      const ['en', 'bn', 'hi', 'ar', 'es', 'fr', 'de'];

  static Map<String, Map<String, String>> get localizedValues => _mergedValues;

  static Set<String> get allKeys => _mergedValues['en']!.keys.toSet();
}
