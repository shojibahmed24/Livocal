import 'dart:convert';
import 'dart:io';

Future<void> main() async {
  final context = SecurityContext(withTrustedRoots: false)
    ..setTrustedCertificates('assets/certs/gts_we1.pem')
    ..setTrustedCertificates('assets/certs/gts_root_r4.pem')
    ..setTrustedCertificates('assets/certs/globalsign_root_ca.pem');

  final client = HttpClient();
  client.connectionFactory = (Uri uri, String? proxyHost, int? proxyPort) {
    if (uri.scheme != 'https') {
      return Socket.startConnect(uri.host, uri.port);
    }
    if (uri.host == 'livocal.app' || uri.host == 'www.livocal.app') {
      return SecureSocket.startConnect(
        uri.host,
        uri.port,
        context: context,
      );
    }
    return SecureSocket.startConnect(uri.host, uri.port);
  };

  final request = await client
      .getUrl(Uri.parse('https://livocal.app/health'))
      .timeout(const Duration(seconds: 15));
  final response = await request.close().timeout(const Duration(seconds: 15));
  final body = await response.transform(utf8.decoder).join();
  print('factory OK: ${response.statusCode} ${body.length} bytes');
  client.close(force: true);
}
