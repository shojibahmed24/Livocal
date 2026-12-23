import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:livocal/shared/services/pinned_tls.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  testWidgets(
    'pinned package:http client reaches the Livocal health endpoint',
    (tester) async {
      await tester.runAsync(() async {
        await PinnedTls.init();
        HttpOverrides.global = PinnedHttpOverrides();
        final response = await http
            .get(Uri.parse('https://livocal.app/health'))
            .timeout(const Duration(seconds: 20));
        expect(response.statusCode, 200);
      });
    },
    skip: Platform.environment['RUN_LIVE_TLS_TEST'] != '1',
    timeout: const Timeout(Duration(seconds: 60)),
  );
}
