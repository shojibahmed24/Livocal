import 'dart:convert';
import 'dart:io';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:http/http.dart' as http;

import 'package:livocal/shared/constants/app_config.dart';
import 'package:livocal/shared/services/app_check_service.dart';

/// Uploads a status image to the private Supabase bucket through the relay.
/// The returned URL only works with a Firebase auth header and is checked
/// against the status's allowedUserIds list.
class StatusMediaService {
  StatusMediaService._();

  static const int maxBytes = 6 * 1024 * 1024;

  static const Map<String, String> _mime = {
    'jpg': 'image/jpeg',
    'jpeg': 'image/jpeg',
    'png': 'image/png',
    'webp': 'image/webp',
    'heic': 'image/heic',
    'heif': 'image/heif',
  };

  static Future<String> upload(File file) async {
    final token = await FirebaseAuth.instance.currentUser?.getIdToken();
    if (token == null) throw StateError('auth');
    final bytes = await file.readAsBytes();
    if (bytes.isEmpty) throw StateError('empty');
    if (bytes.length > maxBytes) throw StateError('too_large');

    final name = file.path.split(Platform.pathSeparator).last;
    final dot = name.lastIndexOf('.');
    final ext = dot >= 0 ? name.substring(dot + 1).toLowerCase() : 'jpg';
    final mime = _mime[ext] ?? 'image/jpeg';
    final response = await http
        .post(
          Uri.parse('${AppConfig.statusMediaUrl}?ext=$ext'),
          headers: await AppCheckService.withAppCheck({
            'Authorization': 'Bearer $token',
            'Content-Type': mime,
          }),
          body: bytes,
        )
        .timeout(const Duration(seconds: 90));
    if (response.statusCode != 200) {
      throw StateError('status_media_${response.statusCode}');
    }
    final data = jsonDecode(response.body);
    final url = data is Map ? (data['url'] ?? '').toString() : '';
    if (url.isEmpty) throw StateError('status_media_missing_url');
    return url;
  }
}
