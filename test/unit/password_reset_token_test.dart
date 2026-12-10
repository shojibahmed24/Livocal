import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:livocal/features/auth/data/repositories/auth_repository.dart';

void main() {
  group('Password reset proof parsing', () {
    test('accepts only a non-empty string token', () {
      expect(FirebaseAuthRepository.resetTokenFrom({}), isNull);
      expect(
        FirebaseAuthRepository.resetTokenFrom({'resetToken': ''}),
        isNull,
      );
      expect(
        FirebaseAuthRepository.resetTokenFrom({'resetToken': 42}),
        isNull,
      );
      expect(
        FirebaseAuthRepository.resetTokenFrom({'resetToken': 'abc123'}),
        'abc123',
      );
    });

    test('2FA verification carries the reset proof to setPassword', () {
      final source = File(
        'lib/features/auth/data/repositories/auth_repository.dart',
      ).readAsStringSync();
      final start = source.indexOf('Future<bool> verifyTwoFactor');
      expect(start, greaterThan(0));
      final body = source.substring(start, start + 2200);
      expect(
        body.contains('pendingPasswordResetToken = resetTokenFrom(data)'),
        isTrue,
        reason: '2FA login must preserve the one-time reset proof',
      );
    });
  });
}
