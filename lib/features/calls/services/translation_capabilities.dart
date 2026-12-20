import 'dart:async';
import 'dart:convert';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

import 'package:livocal/features/calls/models/call_language.dart';
import 'package:livocal/shared/constants/app_config.dart';
import 'package:livocal/shared/services/app_check_service.dart';
import 'package:livocal/shared/utils/shared_pref.dart';

/// Caches the active relay translation provider's supported language codes.
///
/// The relay is the source of truth. A persisted copy allows offline and
/// cold-start use, while a bundled Gemini-compatible fallback covers fresh
/// installs that have never fetched capabilities.
class TranslationCapabilities {
  TranslationCapabilities._();

  static final TranslationCapabilities instance = TranslationCapabilities._();

  static const String prefKey = 'translation_capabilities_v1';

  /// Language codes that the bundled fallback (Gemini) cannot translate.
  static const Set<String> _offlineUnsupportedBases = {
    'as',
    'or',
    'ps',
    'yo',
  };

  final Set<String> _supported = <String>{};
  bool _loaded = false;

  /// Monotonically increasing id of the latest started [refresh] call.
  ///
  /// Only the request whose generation still matches when its response settles
  /// may persist or apply results. A slower older response is ignored (returns
  /// false) so it can never overwrite newer provider capabilities.
  int _refreshGeneration = 0;

  bool get isLoaded => _loaded;

  Set<String> get supportedCodes => Set<String>.unmodifiable(_supported);

  /// Loads the last-known supported codes persisted by [refresh].
  Future<void> init() async {
    try {
      if (!SharedPref.isInitialized) return;
      final raw = SharedPref.instance.getString(prefKey);
      if (raw == null || raw.isEmpty) return;
      final decoded = jsonDecode(raw);
      if (decoded is! Map) return;
      final languages = _parseLanguages(decoded['languages']);
      if (languages == null) return;
      _supported
        ..clear()
        ..addAll(languages);
      _loaded = true;
    } catch (e) {
      debugPrint('[TranslationCapabilities] init failed: $e');
    }
  }

  /// Fetches the active provider's capabilities from the relay.
  ///
  /// Returns false on any failure and leaves the previous supported set
  /// untouched. Tests may inject [client], [idToken] and [headers] to avoid
  /// Firebase and real network access.
  Future<bool> refresh({
    http.Client? client,
    String? idToken,
    Map<String, String>? headers,
  }) async {
    final generation = ++_refreshGeneration;
    final httpClient = client ?? http.Client();
    try {
      final Map<String, String> requestHeaders;
      if (headers != null) {
        if (idToken == null || idToken.trim().isEmpty) return false;
        requestHeaders = {
          'Authorization': 'Bearer $idToken',
          ...headers,
        };
      } else {
        final token = await FirebaseAuth.instance.currentUser?.getIdToken();
        if (token == null || token.trim().isEmpty) return false;
        requestHeaders = await AppCheckService.withAppCheck({
          'Authorization': 'Bearer $token',
        });
      }

      if (generation != _refreshGeneration) return false;
      final response = await httpClient
          .get(
            Uri.parse(AppConfig.translationCapabilitiesUrl),
            headers: requestHeaders,
          )
          .timeout(const Duration(seconds: 3));
      if (generation != _refreshGeneration) return false;
      if (response.statusCode != 200) return false;

      final decoded = jsonDecode(response.body);
      if (decoded is! Map || decoded['success'] != true) return false;
      final languages = _parseLanguages(decoded['languages']);
      if (languages == null) return false;

      if (generation != _refreshGeneration) return false;
      if (SharedPref.isInitialized) {
        await SharedPref.instance.setString(
          prefKey,
          jsonEncode({'languages': languages.toList(growable: false)}),
        );
      }
      if (generation != _refreshGeneration) return false;

      _supported
        ..clear()
        ..addAll(languages);
      _loaded = true;
      return true;
    } catch (e) {
      debugPrint('[TranslationCapabilities] refresh failed: $e');
      return false;
    } finally {
      if (client == null) httpClient.close();
    }
  }

  /// Whether [code] can be translated by the active provider.
  ///
  /// Before any capabilities have been loaded this falls back to the bundled
  /// Gemini-compatible support list.
  bool supports(String? code) {
    final normalized = CallLanguageRegistry.normalizeCode(code);
    if (normalized.isEmpty) return false;
    if (_loaded) return _supported.contains(normalized);

    final base = normalized.toLowerCase().split('-').first.split('_').first;
    if (_offlineUnsupportedBases.contains(base)) return false;
    return CallLanguageRegistry.isSupportedLanguage(normalized);
  }

  @visibleForTesting
  void resetForTests() {
    _refreshGeneration++;
    _supported.clear();
    _loaded = false;
  }

  @visibleForTesting
  void applySupportedCodes(Iterable<String> codes) {
    _supported
      ..clear()
      ..addAll(_normalizeCodes(codes));
    _loaded = true;
  }

  static List<String>? _parseLanguages(dynamic raw) {
    if (raw is! List) return null;
    final codes = <String>[];
    for (final item in raw) {
      if (item is! String || item.trim().isEmpty) return null;
      codes.add(item);
    }
    return _normalizeCodes(codes);
  }

  static List<String> _normalizeCodes(Iterable<String> codes) {
    final result = <String>[];
    for (final code in codes) {
      final normalized = CallLanguageRegistry.normalizeCode(code);
      if (normalized.isEmpty) continue;
      if (!result.contains(normalized)) result.add(normalized);
    }
    return result;
  }
}
