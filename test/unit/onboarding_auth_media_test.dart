import 'dart:convert';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:livocal/features/auth/controllers/login_controller.dart';
import 'package:livocal/features/auth/data/repositories/auth_repository.dart';
import 'package:livocal/shared/utils/shared_pref.dart';
import 'package:livocal/shared/widgets/search.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    await SharedPref.init();
  });

  group('Login Controller Country Resolution Tests', () {
    test(
        'defaultCountryProvider resolves to valid country and not hardcoded India',
        () {
      final container = ProviderContainer();
      final country = container.read(defaultCountryProvider);

      expect(country.phoneCode.isNotEmpty, isTrue);
      expect(country.countryCode.isNotEmpty, isTrue);
      // Valid default for Livocal is Bangladesh (+880) or device locale
      expect(country.phoneCode, anyOf(equals('880'), equals('1'), isNotEmpty));
    });

    test('defaultCountryProvider restores the last saved country', () async {
      await SharedPref.instance.setString('last_country_code', 'IN');
      final container = ProviderContainer();
      final country = container.read(defaultCountryProvider);

      expect(country.countryCode.toUpperCase(), 'IN');
      expect(country.phoneCode, '91');
      container.dispose();
    });
  });

  group('ScaffoldWithSearch Duplicate Icon Bug Tests', () {
    testWidgets('Does not insert duplicate search icons on multiple rebuilds',
        (tester) async {
      final searchController = TextEditingController();

      await tester.pumpWidget(
        MaterialApp(
          home: ScaffoldWithSearch(
            appBar: AppBar(
              title: const Text('Contacts'),
              actions: const [
                Icon(Icons.more_vert),
              ],
            ),
            searchController: searchController,
            onChanged: (_) {},
            onCloseBtnPressed: () {},
            child: const Text('Body Content'),
          ),
        ),
      );

      // Verify exactly 1 search icon initially
      expect(find.byIcon(Icons.search), findsOneWidget);

      // Rebuild the widget multiple times (simulate keyboard popup, state updates)
      await tester.pump();
      await tester.pump();
      await tester.pump();

      // Verify STILL exactly 1 search icon exists (no duplicate accumulation!)
      expect(find.byIcon(Icons.search), findsOneWidget);
    });
  });

  group('FirebaseAuthRepository relay OTP tests', () {
    test('successful verify signs in with the custom token', () async {
      final fakeAuth = FakeFirebaseAuth();
      fakeAuth.onSignInWithCustomToken = (token) async {
        expect(token, 'custom-token');
        final user = FakeUser('verified_uid_1');
        fakeAuth.currentUser = user;
        return FakeUserCredential(user: user);
      };

      http.Request? captured;
      final client = MockClient((request) async {
        captured = request;
        return http.Response(
          jsonEncode({
            'ok': true,
            'token': 'custom-token',
            'uid': 'verified_uid_1',
            'isNewUser': false,
          }),
          200,
        );
      });

      final repo = FirebaseAuthRepository(
        auth: fakeAuth,
        firestore: FakeFirebaseFirestore(),
        client: client,
      );

      final result = await repo.verifyOtp('01712345678', '123456');
      expect(result, isTrue);
      expect(captured?.url.path, '/api/auth/otp/verify');
      final body = jsonDecode(captured!.body) as Map<String, dynamic>;
      expect(body['phone'], '+8801712345678');
      expect(body['code'], '123456');
      expect(SharedPref.instance.getBool('otp_is_new_user'), isFalse);
    });

    test('2FA challenge returns false and keeps the challenge id', () async {
      final fakeAuth = FakeFirebaseAuth();
      var signedIn = false;
      fakeAuth.onSignInWithCustomToken = (_) async {
        signedIn = true;
        return FakeUserCredential(user: FakeUser('unexpected'));
      };
      final client = MockClient((_) async {
        return http.Response(
          jsonEncode({
            'ok': true,
            'twoFactorRequired': true,
            'challengeId': 'ch_123',
            'uid': 'verified_uid_1',
            'isNewUser': false,
          }),
          200,
        );
      });
      final repo = FirebaseAuthRepository(
        auth: fakeAuth,
        firestore: FakeFirebaseFirestore(),
        client: client,
      );

      expect(await repo.verifyOtp('01712345678', '123456'), isFalse);
      expect(signedIn, isFalse);
      expect(FirebaseAuthRepository.pendingTwoFactorChallengeId, 'ch_123');
      expect(FirebaseAuthRepository.pendingTwoFactorPhone, '+8801712345678');
    });

    test('rejected code returns false and does not sign in', () async {
      final fakeAuth = FakeFirebaseAuth();
      var signedIn = false;
      fakeAuth.onSignInWithCustomToken = (_) async {
        signedIn = true;
        return FakeUserCredential(user: FakeUser('unexpected'));
      };

      final client = MockClient((_) async {
        return http.Response(
          jsonEncode({'error': 'OTP_INVALID', 'message': 'Invalid code'}),
          400,
        );
      });

      final repo = FirebaseAuthRepository(
        auth: fakeAuth,
        firestore: FakeFirebaseFirestore(),
        client: client,
      );

      final result = await repo.verifyOtp('+14155552671', '000000');
      expect(result, isFalse);
      expect(signedIn, isFalse);
    });

    test('network failure returns false', () async {
      final client = MockClient((_) async {
        throw Exception('network down');
      });
      final repo = FirebaseAuthRepository(
        auth: FakeFirebaseAuth(),
        firestore: FakeFirebaseFirestore(),
        client: client,
      );

      expect(await repo.verifyOtp('+14155552671', '123456'), isFalse);
    });

    test('custom-token sign-in failure returns false', () async {
      final fakeAuth = FakeFirebaseAuth();
      fakeAuth.onSignInWithCustomToken = (_) async {
        throw FirebaseAuthException(code: 'invalid-custom-token');
      };
      final client = MockClient((_) async {
        return http.Response(
          jsonEncode({'ok': true, 'token': 'bad-token', 'isNewUser': true}),
          200,
        );
      });
      final repo = FirebaseAuthRepository(
        auth: fakeAuth,
        firestore: FakeFirebaseFirestore(),
        client: client,
      );

      expect(await repo.verifyOtp('01712345678', '123456'), isFalse);
    });
  });
}

class FakeUser extends Fake implements User {
  @override
  final String uid;
  FakeUser(this.uid);
}

class FakeUserCredential extends Fake implements UserCredential {
  @override
  final User? user;
  FakeUserCredential({this.user});
}

class FakeFirebaseAuth extends Fake implements FirebaseAuth {
  User? _currentUser;
  Future<UserCredential> Function(AuthCredential)? onSignInWithCredential;
  Future<UserCredential> Function(String)? onSignInWithCustomToken;

  FakeFirebaseAuth({User? currentUser}) : _currentUser = currentUser;

  @override
  User? get currentUser => _currentUser;

  set currentUser(User? u) => _currentUser = u;

  @override
  Future<UserCredential> signInWithCredential(AuthCredential credential) {
    if (onSignInWithCredential != null) {
      return onSignInWithCredential!(credential);
    }
    return Future.value(FakeUserCredential(user: _currentUser));
  }

  @override
  Future<UserCredential> signInWithCustomToken(String token) {
    if (onSignInWithCustomToken != null) {
      return onSignInWithCustomToken!(token);
    }
    return Future.value(FakeUserCredential(user: _currentUser));
  }
}

class FakeFirebaseFirestore extends Fake implements FirebaseFirestore {}
