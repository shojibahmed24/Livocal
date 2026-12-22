import 'dart:async';
import 'dart:convert';

import 'package:app_links/app_links.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart' as fb_auth;
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;

import 'package:livocal/features/chat/views/chat.dart';
import 'package:livocal/shared/constants/app_config.dart';
import 'package:livocal/shared/models/user.dart';
import 'package:livocal/shared/services/app_check_service.dart';
import 'package:livocal/shared/utils/abc.dart';
import 'package:livocal/shared/utils/navigator_key.dart';
import 'package:livocal/shared/utils/phone_normalizer.dart';

/// Handles `livocal://chat/<username>` links and verified
/// `https://livocal.app/u/<username>` App Links from the public profile page.
class DeepLinkService {
  DeepLinkService._();

  static bool _started = false;
  static const Set<String> _appLinkHosts = {'livocal.app', 'www.livocal.app'};

  static Future<void> init() async {
    if (_started) return;
    _started = true;
    final links = AppLinks();
    try {
      final initial = await links.getInitialLink();
      if (initial != null) _handle(initial);
    } catch (e) {
      debugPrint('[DeepLink] initial failed: $e');
    }
    links.uriLinkStream.listen(
      _handle,
      onError: (Object e) => debugPrint('[DeepLink] stream error: $e'),
    );
  }

  static Future<void> _handle(Uri uri) async {
    final isCustom = uri.scheme == 'livocal' && uri.host == 'chat';
    final isAppLink = uri.scheme == 'https' &&
        _appLinkHosts.contains(uri.host) &&
        uri.pathSegments.length >= 2 &&
        (uri.pathSegments.first == 'u' ||
            uri.pathSegments.first == 'chat' ||
            uri.pathSegments.first == 'add');
    if (!isCustom && !isAppLink) return;

    final self = getCurrentUser();
    if (self == null) return;

    final phoneQuery = (uri.queryParameters['phone'] ?? '').trim();
    if (isCustom && phoneQuery.isNotEmpty) {
      await _openByPhone(phoneQuery, self);
      return;
    }
    if (isAppLink && uri.pathSegments.first == 'add') {
      await _openByPhone(uri.pathSegments[1].trim(), self);
      return;
    }

    final username = isCustom
        ? (uri.pathSegments.isNotEmpty
            ? uri.pathSegments.first.trim()
            : (uri.queryParameters['username'] ?? '').trim())
        : uri.pathSegments[1].trim();
    if (username.isEmpty) return;

    try {
      final token = await FirebaseAuthToken.current();
      if (token == null) return;
      final response = await http
          .get(
            Uri.parse(AppConfig.publicUserUrl(username)),
            headers: await AppCheckService.withAppCheck({
              'Authorization': 'Bearer $token',
            }),
          )
          .timeout(const Duration(seconds: 10));
      if (response.statusCode != 200) return;
      final data = jsonDecode(response.body);
      if (data is! Map) return;
      final uid = (data['uid'] ?? '').toString();
      if (uid.isEmpty) return;
      await _openUserById(uid, self);
    } catch (e) {
      debugPrint('[DeepLink] open chat failed: $e');
    }
  }

  static Future<void> _openByPhone(String rawPhone, User self) async {
    final digits = PhoneNormalizer.digitsOnly(rawPhone);
    if (digits.length < 6 || digits.length > 15) return;
    try {
      final token = await FirebaseAuthToken.current();
      if (token == null) return;
      final hashes = PhoneNormalizer.matchKeys(digits)
          .map(PhoneNormalizer.hashKey)
          .where((h) => h.isNotEmpty)
          .toSet()
          .toList();
      final response = await http
          .post(
            Uri.parse(AppConfig.matchContactsUrl),
            headers: await AppCheckService.withAppCheck({
              'Content-Type': 'application/json',
              'Authorization': 'Bearer $token',
            }),
            body: jsonEncode({'phoneNumbers': hashes}),
          )
          .timeout(const Duration(seconds: 10));
      if (response.statusCode != 200) return;
      final data = jsonDecode(response.body);
      final matches = data is Map ? data['matches'] as List<dynamic>? : null;
      if (matches == null || matches.isEmpty) return;
      String uid = '';
      for (final raw in matches) {
        final candidate = ((raw as Map)['id'] ?? '').toString();
        if (candidate.isNotEmpty && candidate != self.id) {
          uid = candidate;
          break;
        }
      }
      if (uid.isEmpty) return;
      await _openUserById(uid, self);
    } catch (e) {
      debugPrint('[DeepLink] open phone chat failed: $e');
    }
  }

  static Future<void> _openUserById(String uid, User self) async {
    try {
      final snap =
          await FirebaseFirestore.instance.collection('users').doc(uid).get();
      if (!snap.exists) return;
      final map = Map<String, dynamic>.from(snap.data() ?? const {});
      map['id'] = uid;
      final peer = User.fromMap(map);

      final context = appNavigatorKey.currentContext;
      if (context == null || !context.mounted) return;
      await Navigator.of(context).push(
        MaterialPageRoute(
          builder: (_) => ChatPage(
            self: self,
            other: peer,
            otherUserContactName: peer.name,
          ),
        ),
      );
    } catch (e) {
      debugPrint('[DeepLink] open user failed: $e');
    }
  }
}

class FirebaseAuthToken {
  FirebaseAuthToken._();
  static Future<String?> current() async {
    try {
      return await fb_auth.FirebaseAuth.instance.currentUser?.getIdToken();
    } catch (_) {
      return null;
    }
  }
}
