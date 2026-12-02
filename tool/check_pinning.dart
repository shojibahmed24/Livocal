import 'dart:convert';
import 'dart:io';

Future<void> main() async {
  final context = SecurityContext(withTrustedRoots: false)
    ..setTrustedCertificates('assets/certs/gts_we1.pem')
    ..setTrustedCertificates('assets/certs/gts_root_r4.pem')
    ..setTrustedCertificates('assets/certs/globalsign_root_ca.pem');
  final client = HttpClient(context: context);
  try {
    final request = await client.getUrl(Uri.parse('https://livocal.app/health'));
    final response = await request.close();
    final body = await response.transform(utf8.decoder).join();
    if (response.statusCode != 200) {
      throw StateError('unexpected status ${response.statusCode}');
    }
    print('pinned TLS OK: ${response.statusCode} ${body.length} bytes');
  } finally {
    client.close(force: true);
  }
}
