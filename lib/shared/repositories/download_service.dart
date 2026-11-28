import 'dart:io';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

/// Downloads chat attachments to the device.
///
/// Cloudinary files are fetched over HTTPS; legacy Firebase Storage URLs keep
/// using the Storage SDK. There is no byte-progress stream for HTTP downloads,
/// so callers should show an indeterminate indicator.
class DownloadService {
  static DownloadService instance = DownloadService();

  static Future<void> download({
    required String taskId,
    required String url,
    required String path,
    void Function()? onDownloadComplete,
    void Function()? onDownloadError,
  }) async {
    try {
      final file = File(path);
      await file.parent.create(recursive: true);

      if (url.startsWith('http')) {
        Map<String, String>? headers;
        if (url.contains('/api/files/private/')) {
          final token = await FirebaseAuth.instance.currentUser?.getIdToken();
          if (token != null) {
            headers = {'Authorization': 'Bearer $token'};
          }
        }
        final response = await http
            .get(Uri.parse(url), headers: headers)
            .timeout(const Duration(seconds: 90));
        if (response.statusCode != 200) {
          throw Exception('HTTP ${response.statusCode}');
        }
        await file.writeAsBytes(response.bodyBytes, flush: true);
      } else {
        await FirebaseStorage.instance.refFromURL(url).writeToFile(file);
      }

      onDownloadComplete?.call();
    } catch (e) {
      debugPrint('[DownloadService] download failed for $taskId: $e');
      onDownloadError?.call();
    }
  }

  static Future<void> cancelDownload(String taskId) async {
    // HTTP downloads cannot be aborted mid-stream; the caller's UI is reset.
  }
}
