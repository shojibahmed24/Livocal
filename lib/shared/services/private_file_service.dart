import 'dart:convert';
import 'dart:io';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

import 'package:livocal/shared/constants/app_config.dart';
import 'package:livocal/shared/security/media_url_guard.dart';
import 'package:livocal/shared/services/app_check_service.dart';

/// Failure while uploading to the private chat bucket.
class PrivateFileException implements Exception {
  final String code;

  const PrivateFileException(this.code);

  @override
  String toString() => 'PrivateFileException($code)';
}

/// Uploads chat attachments to the private Supabase bucket through the relay.
///
/// The returned URL points at `/api/files/private/...`, which only serves the
/// file to the two chat participants after a Firebase token check.
class PrivateFileService {
  PrivateFileService._();

  static const int maxBytes = 25 * 1024 * 1024;

  static Future<String> upload(
    File file, {
    required String peerId,
  }) async {
    final token = await FirebaseAuth.instance.currentUser?.getIdToken();
    if (token == null) throw const PrivateFileException('auth');

    final bytes = await file.readAsBytes();
    if (bytes.isEmpty) throw const PrivateFileException('empty');
    if (bytes.length > maxBytes) {
      throw const PrivateFileException('too_large');
    }

    final name = file.path.split(Platform.pathSeparator).last;
    final dot = name.lastIndexOf('.');
    final ext = dot >= 0 ? name.substring(dot + 1).toLowerCase() : '';
    final query = Uri(
      queryParameters: {'ext': ext, 'peerId': peerId, 'name': name},
    ).query;

    final response = await http
        .post(
          Uri.parse('${AppConfig.privateFileUploadUrl}?$query'),
          headers: await AppCheckService.withAppCheck({
            'Authorization': 'Bearer $token',
            'Content-Type': 'application/octet-stream',
          }),
          body: bytes,
        )
        .timeout(const Duration(seconds: 90));

    switch (response.statusCode) {
      case 200:
        break;
      case 401:
      case 403:
        throw const PrivateFileException('auth');
      case 413:
        throw const PrivateFileException('too_large');
      case 503:
        throw const PrivateFileException('not_configured');
      case 400:
        throw const PrivateFileException('unsupported');
      default:
        debugPrint('[PrivateFileService] HTTP ${response.statusCode}');
        throw const PrivateFileException('failed');
    }

    final data = jsonDecode(response.body);
    final url = data is Map ? (data['url'] ?? '').toString() : '';
    if (url.isEmpty) throw const PrivateFileException('failed');
    return url;
  }

  /// True only for trusted relay URLs served by the authenticated proxy.
  static bool isPrivate(String url) =>
      MediaUrlGuard.isTrustedPrivateMediaUrl(url);

  /// Firebase auth header for private media requests (image widgets/downloads).
  static Future<Map<String, String>> authHeaders() async {
    final token = await FirebaseAuth.instance.currentUser?.getIdToken();
    if (token == null) return const {};
    return {'Authorization': 'Bearer $token'};
  }

  /// Auth headers only when [url] is a trusted private relay URL.
  static Future<Map<String, String>> authHeadersForUrl(String url) async {
    if (!MediaUrlGuard.isTrustedPrivateMediaUrl(url)) return const {};
    return authHeaders();
  }
}
