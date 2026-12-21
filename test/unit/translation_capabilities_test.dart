import 'dart:async';
import 'dart:io';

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

  test('init ignores corrupt persisted entries and keeps valid codes',
      () async {
    await SharedPref.instance.setString(
      TranslationCapabilities.prefKey,
      '{"languages":["bn",5,"","en"]}',
    );
    final capabilities = TranslationCapabilities.instance;
    capabilities.resetForTests();
    await capabilities.init();

    expect(capabilities.isLoaded, isTrue);
    expect(capabilities.supports('bn'), isTrue);
    expect(capabilities.supports('en'), isTrue);
    expect(capabilities.supports('hi'), isFalse);
  });

  test('init stays unloaded for malformed or non-list persisted payloads',
      () async {
    final capabilities = TranslationCapabilities.instance;
    const payloads = <String>[
      '{"languages":"en"}',
      '{"languages":null}',
      '{"languages":{"en":true}}',
      '{}',
      'not json',
    ];

    for (final payload in payloads) {
      await SharedPref.instance.setString(
        TranslationCapabilities.prefKey,
        payload,
      );
      capabilities.resetForTests();
      await capabilities.init();
      expect(capabilities.isLoaded, isFalse, reason: payload);
    }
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

  test('malformed 200 payloads are rejected without mutating cached state',
      () async {
    final capabilities = TranslationCapabilities.instance;
    capabilities.applySupportedCodes(['en', 'hi']);
    final persistedBefore =
        SharedPref.instance.getString(TranslationCapabilities.prefKey);

    const payloads = <String>[
      '{"success":false,"languages":["bn"]}',
      '{"languages":["bn"]}',
      '{"success":true,"languages":[1,2]}',
      '{"success":true,"languages":["en", ""]}',
      '{"success":true,"languages":["en", 7]}',
      '{"success":true,"languages":"en"}',
      '{"success":true}',
      '[]',
      'not json',
    ];

    for (final payload in payloads) {
      final ok = await capabilities.refresh(
        client: MockClient((_) async => http.Response(payload, 200)),
        idToken: 't',
        headers: const {},
      );

      expect(ok, isFalse, reason: 'malformed payload must be rejected: $payload');
      expect(capabilities.isLoaded, isTrue, reason: payload);
      expect(capabilities.supports('en'), isTrue, reason: payload);
      expect(capabilities.supports('hi'), isTrue, reason: payload);
      expect(capabilities.supports('bn'), isFalse, reason: payload);
      expect(
        SharedPref.instance.getString(TranslationCapabilities.prefKey),
        persistedBefore,
        reason: 'malformed payload must not persist: $payload',
      );
    }
  });

  test('stale refresh cannot overwrite a newer successful refresh', () async {
    final capabilities = TranslationCapabilities.instance;
    final slowResponse = Completer<http.Response>();
    final fastResponse = Completer<http.Response>();
    final slowClient = MockClient((_) => slowResponse.future);
    final fastClient = MockClient((_) => fastResponse.future);

    final slowRefresh = capabilities.refresh(
      client: slowClient,
      idToken: 't',
      headers: const {},
    );
    final fastRefresh = capabilities.refresh(
      client: fastClient,
      idToken: 't',
      headers: const {},
    );

    fastResponse.complete(
      http.Response(
        '{"success":true,"provider":"soniox","languages":["hi"]}',
        200,
      ),
    );
    expect(await fastRefresh, isTrue);
    expect(capabilities.supportedCodes, {'hi'});
    expect(capabilities.supports('en'), isFalse);

    slowResponse.complete(
      http.Response(
        '{"success":true,"provider":"palabra","languages":["en"]}',
        200,
      ),
    );
    expect(await slowRefresh, isFalse);
    expect(capabilities.supportedCodes, {'hi'});
    expect(capabilities.supports('en'), isFalse);
    final persisted =
        SharedPref.instance.getString(TranslationCapabilities.prefKey);
    expect(persisted, contains('"hi"'));
    expect(persisted, isNot(contains('"en"')));
  });

  test('newer failed refresh cannot discard an older successful refresh',
      () async {
    final capabilities = TranslationCapabilities.instance;
    final slowResponse = Completer<http.Response>();
    final slowClient = MockClient((_) => slowResponse.future);
    final failingClient =
        MockClient((_) async => http.Response('server error', 500));

    final slowRefresh = capabilities.refresh(
      client: slowClient,
      idToken: 't',
      headers: const {},
    );
    final newerRefresh = capabilities.refresh(
      client: failingClient,
      idToken: 't',
      headers: const {},
    );

    expect(await newerRefresh, isFalse);
    expect(capabilities.isLoaded, isFalse);

    slowResponse.complete(
      http.Response(
        '{"success":true,"provider":"palabra","languages":["en"]}',
        200,
      ),
    );
    expect(await slowRefresh, isTrue);
    expect(capabilities.isLoaded, isTrue);
    expect(capabilities.supportedCodes, {'en'});
    expect(capabilities.supports('en'), isTrue);
    final persisted =
        SharedPref.instance.getString(TranslationCapabilities.prefKey);
    expect(persisted, contains('"en"'));
  });

  test('newer missing-token refresh cannot discard an older successful refresh',
      () async {
    final capabilities = TranslationCapabilities.instance;
    final slowResponse = Completer<http.Response>();
    final slowClient = MockClient((_) => slowResponse.future);

    final slowRefresh = capabilities.refresh(
      client: slowClient,
      idToken: 't',
      headers: const {},
    );
    final newerRefresh = capabilities.refresh(
      client: slowClient,
      idToken: '',
      headers: const {},
    );

    expect(await newerRefresh, isFalse);

    slowResponse.complete(
      http.Response(
        '{"success":true,"provider":"soniox","languages":["hi"]}',
        200,
      ),
    );
    expect(await slowRefresh, isTrue);
    expect(capabilities.supportedCodes, {'hi'});
    expect(capabilities.supports('hi'), isTrue);
  });

  test('app bootstrap starts a fire-and-forget capability refresh', () {
    final source = File('lib/main.dart').readAsStringSync();
    final initIndex =
        source.indexOf('TranslationCapabilities.instance.init');
    expect(initIndex, greaterThanOrEqualTo(0));
    final refreshIndex = source.indexOf(
      'TranslationCapabilities.instance.refresh()',
      initIndex,
    );
    expect(
      refreshIndex,
      greaterThan(initIndex),
      reason: 'startup refresh must run after the persisted cache is loaded',
    );
    final window = source.substring(initIndex, refreshIndex + 120);
    expect(
      window.contains('unawaited(') || window.contains('.catchError('),
      isTrue,
      reason: 'startup refresh must be fire-and-forget and error-safe',
    );
  });
}

/// Clears any capabilities cached by the SharedPref singleton from earlier
/// tests so each test starts from a fresh install state.
Future<void> excludePersistedCapabilities() async {
  if (!SharedPref.isInitialized) return;
  await SharedPref.instance.remove(TranslationCapabilities.prefKey);
}
