import 'dart:io';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

import 'package:livocal/shared/security/media_url_guard.dart';
import 'package:livocal/shared/services/app_check_service.dart';

/// Downloads chat attachments to the device.
///
/// Cloudinary files are fetched over HTTPS; legacy Firebase Storage URLs keep
/// using the Storage SDK. There is no byte-progress stream for HTTP downloads,
/// so callers should show an indeterminate indicator.
class DownloadService {
  static DownloadService instance = DownloadService();
  static const int maxDownloadBytes = 30 * 1024 * 1024;

  static Future<void> download({
    required String taskId,
    required String url,
    required String path,
    void Function()? onDownloadComplete,
    void Function()? onDownloadError,
  }) async {
    try {
      if (!MediaUrlGuard.isTrustedMediaDownloadUrl(url)) {
        throw Exception('untrusted_media_url');
      }
      final file = File(path);
      await file.parent.create(recursive: true);

      if (url.startsWith('https://')) {
        final uri = Uri.parse(url);
        Map<String, String> headers = const {};
        if (MediaUrlGuard.isTrustedPrivateMediaUrl(url)) {
          final token =
              await FirebaseAuth.instance.currentUser?.getIdToken();
          headers = await AppCheckService.withAppCheck({
            if (token != null) 'Authorization': 'Bearer $token',
          });
        }
        final request = http.Request('GET', uri)
          ..followRedirects = false
          ..headers.addAll(headers);
        final streamed = await request
            .send()
            .timeout(const Duration(seconds: 90));
        if (streamed.statusCode != 200) {
          throw Exception('HTTP ${streamed.statusCode}');
        }
        if (streamed.contentLength != null &&
            streamed.contentLength! > maxDownloadBytes) {
          throw Exception('file_too_large');
        }
        final response =
            await http.Response.fromStream(streamed).timeout(
          const Duration(seconds: 90),
        );
        if (response.bodyBytes.length > maxDownloadBytes) {
          throw Exception('file_too_large');
        }
        await file.writeAsBytes(response.bodyBytes, flush: true);
      } else if (url.startsWith('gs://')) {
        await FirebaseStorage.instance.refFromURL(url).writeToFile(file);
      } else {
        throw Exception('unsupported_media_url');
      }

      onDownloadComplete?.call();
    } catch (e) {
      debugPrint('[DownloadService] download failed for $taskId: $e');
      onDownloadError?.call();
    }
  }

  static Future<void> cancelDownload(String taskId) {
    // HTTP downloads cannot be aborted mid-stream; the caller's UI is reset.
    return Future.value();
  }
}
