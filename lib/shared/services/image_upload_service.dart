import 'dart:async';
import 'dart:convert';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:image_picker/image_picker.dart';

import 'package:livocal/shared/constants/app_config.dart';
import 'package:livocal/shared/services/app_check_service.dart';

/// Upload failure with a stable code so the UI can show a clear message.
class ImageUploadException implements Exception {
  final String code;

  const ImageUploadException(this.code);

  @override
  String toString() => 'ImageUploadException($code)';
}

/// Picks and uploads public profile images through the relay.
///
/// The relay signs the Cloudinary request, so no API secret is in the app.
/// Later this can point at Supabase Storage without touching the UI.
class ImageUploadService {
  ImageUploadService._();

  static const int maxBytes = 6 * 1024 * 1024;

  static Future<XFile?> pick({bool camera = false}) {
    return ImagePicker().pickImage(
      source: camera ? ImageSource.camera : ImageSource.gallery,
      maxWidth: 1200,
      imageQuality: 70,
    );
  }

  static Future<String?> pickAndUpload({
    required String folder,
    bool camera = false,
  }) async {
    final picked = await pick(camera: camera);
    if (picked == null) return null;
    return upload(picked, folder: folder);
  }

  /// Sends raw bytes; [folder] is whitelisted again on the server.
  static Future<String> upload(
    XFile image, {
    required String folder,
  }) async {
    final token = await FirebaseAuth.instance.currentUser?.getIdToken();
    if (token == null) throw const ImageUploadException('auth');

    final bytes = await image.readAsBytes();
    if (bytes.isEmpty) throw const ImageUploadException('empty');
    if (bytes.length > maxBytes) {
      throw const ImageUploadException('too_large');
    }

    final http.Response response;
    try {
      response = await http
          .post(
            Uri.parse('${AppConfig.imageUploadUrl}?folder=$folder'),
            headers: await AppCheckService.withAppCheck({
              'Authorization': 'Bearer $token',
              'Content-Type': _mimeType(image.name),
            }),
            body: bytes,
          )
          .timeout(const Duration(seconds: 30));
    } on TimeoutException {
      throw const ImageUploadException('timeout');
    }

    switch (response.statusCode) {
      case 200:
        break;
      case 401:
      case 403:
        throw const ImageUploadException('auth');
      case 413:
        throw const ImageUploadException('too_large');
      case 503:
        throw const ImageUploadException('not_configured');
      default:
        debugPrint('[ImageUploadService] HTTP ${response.statusCode}');
        throw const ImageUploadException('failed');
    }

    final data = jsonDecode(response.body);
    final url = data is Map ? (data['url'] ?? '').toString() : '';
    if (url.isEmpty) throw const ImageUploadException('failed');
    return url;
  }

  /// Human message for any upload failure.
  static String message(Object error, String Function(String key) t) {
    if (error is ImageUploadException) {
      switch (error.code) {
        case 'not_configured':
          return t('imageUploadNotConfigured');
        case 'too_large':
          return t('imageTooLarge');
        case 'timeout':
          return t('imageUploadTimeout');
        case 'auth':
          return t('imageUploadSignIn');
      }
    }
    debugPrint('[ImageUploadService] $error');
    return t('imageUploadFailed');
  }

  static String _mimeType(String name) {
    final lower = name.toLowerCase();
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.webp')) return 'image/webp';
    if (lower.endsWith('.heic')) return 'image/heic';
    if (lower.endsWith('.heif')) return 'image/heif';
    return 'image/jpeg';
  }
}
