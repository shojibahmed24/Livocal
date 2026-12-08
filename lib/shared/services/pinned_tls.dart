import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

/// Certificate pinning for Livocal API traffic.
///
/// The native Android network-security-config pins the same Google Trust
/// Services intermediate/root. Flutter's `dart:io` stack (and therefore
/// `package:http`) ignores that config, so this override installs a
/// host-aware TLS factory: only `livocal.app` / `www.livocal.app` use the
/// pinned CA set, while Firebase/Cloudinary keep the platform trust store.
class PinnedTls {
  PinnedTls._();

  static SecurityContext? _context;

  static SecurityContext? get contextOrNull => _context;

  static bool shouldPin(String host) =>
      host == 'livocal.app' || host == 'www.livocal.app';

  /// `wss` is a TLS scheme just like `https`; WebSocket upgrades must use the
  /// pinned SecureSocket path too, otherwise the socket is opened as plain TCP
  /// on port 0 and the Gemini Live relay times out.
  static bool isTlsScheme(String scheme) =>
      scheme == 'https' || scheme == 'wss';

  static int portFor(Uri uri) {
    if (uri.port != 0) return uri.port;
    return isTlsScheme(uri.scheme) ? 443 : 80;
  }

  static Future<void> init() async {
    try {
      final root = await rootBundle.load('assets/certs/gts_root_r4.pem');
      final intermediate = await rootBundle.load('assets/certs/gts_we1.pem');
      final globalSign = await rootBundle.load(
        'assets/certs/globalsign_root_ca.pem',
      );
      final context = SecurityContext(withTrustedRoots: false);
      context.setTrustedCertificatesBytes(root.buffer.asUint8List());
      context.setTrustedCertificatesBytes(
        intermediate.buffer.asUint8List(),
      );
      context.setTrustedCertificatesBytes(
        globalSign.buffer.asUint8List(),
      );
      _context = context;
      debugPrint('[PinnedTls] loaded GTS WE1 + Root R4 pins');
    } catch (e) {
      debugPrint('[PinnedTls] init failed: $e');
      _context = null;
    }
  }
}

/// Applies [PinnedTls] to every `dart:io` client created by `package:http`
/// and other libraries. Non-Livocal hosts use the normal trust store.
class PinnedHttpOverrides extends HttpOverrides {
  @override
  HttpClient createHttpClient(SecurityContext? context) {
    final client = super.createHttpClient(context);
    client.connectionFactory = (
      Uri uri,
      String? proxyHost,
      int? proxyPort,
    ) {
      final host = uri.host;
      final port = PinnedTls.portFor(uri);
      if (!PinnedTls.isTlsScheme(uri.scheme)) {
        return Socket.startConnect(host, port);
      }
      if (!PinnedTls.shouldPin(host)) {
        return SecureSocket.startConnect(host, port);
      }
      final pins = PinnedTls.contextOrNull;
      if (pins == null) {
        throw const SocketException(
          'Livocal TLS pins unavailable. Refusing unverified API connection.',
        );
      }
      return SecureSocket.startConnect(
        host,
        port,
        context: pins,
      );
    };
    return client;
  }
}
