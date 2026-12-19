import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:livocal/features/calls/services/translation_capabilities.dart';
import 'package:livocal/shared/constants/app_config.dart';
import 'package:livocal/shared/utils/shared_pref.dart';

void main() {
  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    await SharedPref.init();
    await excludePersistedCapabilities();
    TranslationCapabilities.instance.resetForTests();
  });

  test('default offline fallback matches bundled Gemini translation support',
      () {
    final capabilities = TranslationCapabilities.instance;

    expect(capabilities.isLoaded, isFalse);
    expect(capabilities.supports('bn'), isTrue);
    expect(capabilities.supports('bn-IN'), isTrue);
    expect(capabilities.supports('en-GB'), isTrue);
    expect(capabilities.supports('as'), isFalse);
    expect(capabilities.supports('yo'), isFalse);
  });

  test('applySupportedCodes replaces the supported set', () {
    final capabilities = TranslationCapabilities.instance;
    capabilities.applySupportedCodes(['en', 'hi', 'bn-IN']);

    expect(capabilities.isLoaded, isTrue);
    expect(capabilities.supports('en'), isTrue);
    expect(capabilities.supports('bn-IN'), isTrue);
    expect(capabilities.supports('bn'), isFalse);
    expect(capabilities.supports('fil'), isFalse);
  });

  test('refresh fetches, stores, persists and restores supported codes',
      () async {
    Uri? requestedUrl;
    Map<String, String>? requestedHeaders;
    final client = MockClient((request) async {
      requestedUrl = request.url;
      requestedHeaders = request.headers;
      return http.Response(
        '{"success":true,"provider":"palabra","languages":["en","hi"]}',
        200,
        headers: {'content-type': 'application/json'},
      );
    });

    final ok = await TranslationCapabilities.instance.refresh(
      client: client,
      idToken: 't',
      headers: const {},
    );

    expect(ok, isTrue);
    expect(TranslationCapabilities.instance.isLoaded, isTrue);
    expect(TranslationCapabilities.instance.supports('bn'), isFalse);
    expect(TranslationCapabilities.instance.supports('hi'), isTrue);
    expect(requestedUrl.toString(), AppConfig.translationCapabilitiesUrl);
    expect(requestedHeaders?['Authorization'], 'Bearer t');

    final persisted =
        SharedPref.instance.getString(TranslationCapabilities.prefKey);
    expect(persisted, isNotNull);
    expect(persisted, contains('"hi"'));

    TranslationCapabilities.instance.resetForTests();
    expect(TranslationCapabilities.instance.isLoaded, isFalse);
    await TranslationCapabilities.instance.init();
    expect(TranslationCapabilities.instance.isLoaded, isTrue);
    expect(TranslationCapabilities.instance.supports('hi'), isTrue);
    expect(TranslationCapabilities.instance.supports('bn'), isFalse);
  });

  test('explicit headers reject missing or blank tokens without a request',
      () async {
    var requests = 0;
    final client = MockClient((_) async {
      requests++;
      return http.Response(
        '{"success":true,"provider":"gemini","languages":["en"]}',
        200,
      );
    });

    for (final token in const <String?>[null, '', '   ']) {
      final ok = await TranslationCapabilities.instance.refresh(
        client: client,
        idToken: token,
        headers: const {},
      );
      expect(ok, isFalse, reason: 'token=$token');
    }

    expect(requests, 0);
    expect(TranslationCapabilities.instance.isLoaded, isFalse);
  });

  test('empty capabilities from refresh and init disable translation',
      () async {
    final client = MockClient(
      (_) async => http.Response(
        '{"success":true,"provider":null,"languages":[]}',
        200,
        headers: {'content-type': 'application/json'},
      ),
    );

    final ok = await TranslationCapabilities.instance.refresh(
      client: client,
      idToken: 't',
      headers: const {},
    );

    expect(ok, isTrue);
    expect(TranslationCapabilities.instance.isLoaded, isTrue);
    expect(TranslationCapabilities.instance.supports('bn'), isFalse);

    TranslationCapabilities.instance.resetForTests();
    expect(TranslationCapabilities.instance.isLoaded, isFalse);
    await TranslationCapabilities.instance.init();
    expect(TranslationCapabilities.instance.isLoaded, isTrue);
    expect(TranslationCapabilities.instance.supportedCodes, isEmpty);
    expect(TranslationCapabilities.instance.supports('bn'), isFalse);
  });

  test('failed refresh returns false and keeps previous codes', () async {
    final capabilities = TranslationCapabilities.instance;
    capabilities.applySupportedCodes(['en', 'hi']);
    final client = MockClient((_) async => http.Response('server error', 500));

    final ok = await capabilities.refresh(
      client: client,
      idToken: 't',
      headers: const {},
    );

    expect(ok, isFalse);
    expect(capabilities.supports('en'), isTrue);
    expect(capabilities.supports('hi'), isTrue);
    expect(capabilities.supports('bn'), isFalse);
  });
}

/// Clears any capabilities cached by the SharedPref singleton from earlier
/// tests so each test starts from a fresh install state.
Future<void> excludePersistedCapabilities() async {
  if (!SharedPref.isInitialized) return;
  await SharedPref.instance.remove(TranslationCapabilities.prefKey);
}
