import '../constants/app_config.dart';

/// Central allow-list for URLs that may receive Firebase auth headers or be
/// auto-downloaded. Never trust a URL merely because it contains a substring
/// like `/api/files/private/`.
class MediaUrlGuard {
  MediaUrlGuard._();

  static Set<String> get _trustedRelayOrigins {
    final origins = <String>{};
    for (final raw in <String>[
      AppConfig.primaryRelayUrl,
      AppConfig.relayHttpBaseUrl,
    ]) {
      try {
        final uri = Uri.parse(raw);
        if (uri.scheme == 'https' &&
            uri.host.isNotEmpty &&
            uri.userInfo.isEmpty) {
          origins.add(uri.origin);
        }
      } catch (_) {}
    }
    return origins;
  }

  static Uri? parseHttpsUrl(String? raw) {
    final value = (raw ?? '').trim();
    if (value.isEmpty) return null;
    try {
      final uri = Uri.parse(value);
      if (uri.scheme != 'https' || uri.host.isEmpty) return null;
      if (uri.userInfo.isNotEmpty) return null;
      if (uri.hasFragment) return null;
      return uri;
    } catch (_) {
      return null;
    }
  }

  static bool isTrustedRelayOrigin(Uri uri) {
    if (uri.scheme != 'https' || uri.userInfo.isNotEmpty) return false;
    return _trustedRelayOrigins.contains(uri.origin);
  }

  /// True only for `https://<configured-relay>/api/files/private/<safe path>`.
  static bool isTrustedPrivateMediaUrl(String? raw) {
    final uri = parseHttpsUrl(raw);
    if (uri == null || !isTrustedRelayOrigin(uri)) return false;
    if (uri.hasQuery) return false;
    final path = uri.path;
    const prefix = '/api/files/private/';
    if (!path.startsWith(prefix) || path.contains('\\')) return false;
    final rest = path.substring(prefix.length);
    if (rest.isEmpty) return false;
    final segments = rest.split('/');
    for (final segment in segments) {
      if (segment.isEmpty) return false;
      String decoded;
      try {
        decoded = Uri.decodeComponent(segment);
      } catch (_) {
        return false;
      }
      if (decoded.isEmpty ||
          decoded == '.' ||
          decoded == '..' ||
          decoded.contains('/') ||
          decoded.contains('\\') ||
          decoded.contains('\x00')) {
        return false;
      }
    }
    return segments.first == 'chat' || segments.first == 'status';
  }

  // Tokenised room/join links and the public add-contact fallback page.
  static bool isTrustedRoomUrl(String? raw) {
    final uri = parseHttpsUrl(raw);
    if (uri == null || !isTrustedRelayOrigin(uri)) return false;
    if (uri.hasQuery && uri.queryParameters['t'] != null) {
      // tokenised room/join links are expected
    } else if (uri.hasQuery) {
      return false;
    }
    final segments = uri.pathSegments;
    if (segments.length < 2) return false;
    return segments.first == 'room' || segments.first == 'join';
  }

  /// Media download URLs must be https and belong to a known storage host or
  /// the configured relay private-file proxy.
  static bool isTrustedMediaDownloadUrl(String? raw) {
    final uri = parseHttpsUrl(raw);
    if (uri == null) return false;
    if (isTrustedPrivateMediaUrl(raw)) return true;
    final host = uri.host.toLowerCase();
    return host == 'res.cloudinary.com' ||
        host == 'firebasestorage.googleapis.com';
  }
}
