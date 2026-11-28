import 'dart:convert';
import 'dart:io';

import 'package:file_picker/file_picker.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

import 'package:livocal/shared/constants/app_config.dart';
import 'package:livocal/shared/services/app_check_service.dart';

/// Upload failure with a stable code so the UI can show a clear message.
class DocumentUploadException implements Exception {
  final String code;

  const DocumentUploadException(this.code);

  @override
  String toString() => 'DocumentUploadException($code)';
}

/// A picked document that is safe to attach to a case study.
class PickedDocument {
  final String name;
  final String extension;
  final Uint8List bytes;

  const PickedDocument({
    required this.name,
    required this.extension,
    required this.bytes,
  });
}

/// Picks public sample documents (PDF, Office, CSV, TXT, ZIP) and uploads
/// them through the relay to Cloudinary as raw assets.
class DocumentUploadService {
  DocumentUploadService._();

  static const int maxBytes = 12 * 1024 * 1024;
  static const int chatMaxBytes = 25 * 1024 * 1024;

  static const List<String> allowedExtensions = [
    'pdf',
    'doc',
    'docx',
    'xls',
    'xlsx',
    'ppt',
    'pptx',
    'csv',
    'txt',
    'zip',
  ];

  static Future<PickedDocument?> pick() async {
    final result = await FilePicker.platform.pickFiles(
      type: FileType.custom,
      allowedExtensions: allowedExtensions,
      withData: true,
    );
    final files = result?.files ?? const [];
    if (files.isEmpty) return null;
    final file = files.first;
    final ext = (file.extension ?? '').toLowerCase();
    if (!allowedExtensions.contains(ext)) {
      throw const DocumentUploadException('unsupported');
    }
    final bytes = file.bytes ??
        (file.path != null ? await File(file.path!).readAsBytes() : null);
    if (bytes == null || bytes.isEmpty) {
      throw const DocumentUploadException('empty');
    }
    if (bytes.length > maxBytes) {
      throw const DocumentUploadException('too_large');
    }
    return PickedDocument(name: file.name, extension: ext, bytes: bytes);
  }

  static Future<Map<String, String>> pickAndUpload({
    String folder = 'samples',
  }) async {
    final picked = await pick();
    if (picked == null) throw const DocumentUploadException('cancelled');
    return upload(picked, folder: folder);
  }

  /// Uploads an arbitrary existing file (chat attachment, voice note, video).
  static Future<String> uploadFile(
    File file, {
    String folder = 'chat',
    int limit = chatMaxBytes,
  }) async {
    if (!await file.exists()) {
      throw const DocumentUploadException('empty');
    }
    final bytes = await file.readAsBytes();
    if (bytes.isEmpty) throw const DocumentUploadException('empty');
    if (bytes.length > limit) {
      throw const DocumentUploadException('too_large');
    }
    final name = file.path.split(Platform.pathSeparator).last;
    final dot = name.lastIndexOf('.');
    final ext = dot >= 0 ? name.substring(dot + 1).toLowerCase() : '';
    final result = await upload(
      PickedDocument(name: name, extension: ext, bytes: bytes),
      folder: folder,
      limit: limit,
    );
    return result['url'] ?? '';
  }

  static Future<Map<String, String>> upload(
    PickedDocument document, {
    String folder = 'samples',
    int limit = maxBytes,
  }) async {
    if (document.bytes.length > limit) {
      throw const DocumentUploadException('too_large');
    }
    final token = await FirebaseAuth.instance.currentUser?.getIdToken();
    if (token == null) throw const DocumentUploadException('auth');

    final query = Uri(
      queryParameters: {
        'ext': document.extension,
        'name': document.name,
        'folder': folder,
      },
    ).query;
    final response = await http
        .post(
          Uri.parse('${AppConfig.fileUploadUrl}?$query'),
          headers: await AppCheckService.withAppCheck({
            'Authorization': 'Bearer $token',
            'Content-Type': _mimeType(document.extension),
          }),
          body: document.bytes,
        )
        .timeout(const Duration(seconds: 90));

    switch (response.statusCode) {
      case 200:
        break;
      case 401:
      case 403:
        throw const DocumentUploadException('auth');
      case 413:
        throw const DocumentUploadException('too_large');
      case 503:
        throw const DocumentUploadException('not_configured');
      case 400:
        throw const DocumentUploadException('unsupported');
      default:
        debugPrint('[DocumentUploadService] HTTP ${response.statusCode}');
        throw const DocumentUploadException('failed');
    }

    final data = jsonDecode(response.body);
    final url = data is Map ? (data['url'] ?? '').toString() : '';
    if (url.isEmpty) throw const DocumentUploadException('failed');

    return {
      'name': document.name,
      'ext': document.extension,
      'url': url,
    };
  }

  /// Human message for any upload failure.
  static String message(Object error, String Function(String key) t) {
    if (error is DocumentUploadException) {
      switch (error.code) {
        case 'not_configured':
          return t('imageUploadNotConfigured');
        case 'too_large':
          return t('fileTooLarge');
        case 'unsupported':
          return t('fileTypeNotAllowed');
        case 'auth':
          return t('imageUploadSignIn');
      }
    }
    debugPrint('[DocumentUploadService] $error');
    return t('documentUploadFailed');
  }

  static String _mimeType(String ext) {
    switch (ext) {
      case 'pdf':
        return 'application/pdf';
      case 'doc':
        return 'application/msword';
      case 'docx':
        return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      case 'xls':
        return 'application/vnd.ms-excel';
      case 'xlsx':
        return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      case 'ppt':
        return 'application/vnd.ms-powerpoint';
      case 'pptx':
        return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
      case 'csv':
        return 'text/csv';
      case 'txt':
        return 'text/plain';
      case 'zip':
        return 'application/zip';
      case 'mp3':
        return 'audio/mpeg';
      case 'm4a':
        return 'audio/mp4';
      case 'aac':
        return 'audio/aac';
      case 'wav':
        return 'audio/wav';
      case 'ogg':
        return 'audio/ogg';
      case 'opus':
        return 'audio/opus';
      case 'amr':
        return 'audio/amr';
      case 'mp4':
        return 'video/mp4';
      case 'mov':
        return 'video/quicktime';
      case 'webm':
        return 'video/webm';
      case '3gp':
        return 'video/3gpp';
      case 'mkv':
        return 'video/x-matroska';
      case 'avi':
        return 'video/x-msvideo';
      case 'apk':
        return 'application/vnd.android.package-archive';
    }
    return 'application/octet-stream';
  }
}
