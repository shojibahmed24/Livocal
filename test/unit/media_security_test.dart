import 'package:flutter_test/flutter_test.dart';
import 'package:livocal/shared/security/media_url_guard.dart';
import 'package:livocal/shared/utils/storage_paths.dart';

void main() {
  group('MediaUrlGuard', () {
    test('accepts trusted relay private media URLs only', () {
      expect(
        MediaUrlGuard.isTrustedPrivateMediaUrl(
          'https://livocal.app/api/files/private/chat/u1/u2/file.jpg',
        ),
        isTrue,
      );
      expect(
        MediaUrlGuard.isTrustedPrivateMediaUrl(
          'https://livocal.app/api/files/private/status/u1/file.jpg',
        ),
        isTrue,
      );
    });

    test('rejects attacker hosts and traversal or http URLs', () {
      for (final bad in [
        'https://evil.example/api/files/private/leak',
        'https://evillivocal.app/api/files/private/chat/u1/u2/x',
        'http://livocal.app/api/files/private/chat/u1/u2/x',
        'http://evil.example/api/files/private/leak',
        'https://livocal.app/api/files/private/chat/../u2/x',
        'https://livocal.app/api/files/private/chat/%2e%2e/u2/x',
        'https://livocal.app/api/files/private/chat/u1/u2/%2f..%2fx',
        'https://user:pass@livocal.app/api/files/private/chat/u1/u2/x',
        'https://livocal.app/api/files/private/chat/u1/u2/x?redirect=https://evil',
        'https://livocal.app/api/files/private/other/u1/x',
        'https://livocal.app/api/public/profile/x',
      ]) {
        expect(
          MediaUrlGuard.isTrustedPrivateMediaUrl(bad),
          isFalse,
          reason: bad,
        );
      }
    });

    test('download URLs limited to trusted media hosts and relay', () {
      expect(
        MediaUrlGuard.isTrustedMediaDownloadUrl(
          'https://res.cloudinary.com/demo/image/upload/v1/livocal/chat/a.jpg',
        ),
        isTrue,
      );
      expect(
        MediaUrlGuard.isTrustedMediaDownloadUrl(
          'https://firebasestorage.googleapis.com/v0/b/x/o/a.jpg',
        ),
        isTrue,
      );
      expect(
        MediaUrlGuard.isTrustedMediaDownloadUrl(
          'https://livocal.app/api/files/private/chat/u1/u2/a.jpg',
        ),
        isTrue,
      );
      expect(
        MediaUrlGuard.isTrustedMediaDownloadUrl(
          'http://res.cloudinary.com/demo/image/upload/a.jpg',
        ),
        isFalse,
      );
      expect(
        MediaUrlGuard.isTrustedMediaDownloadUrl(
          'https://attacker.example/a.jpg',
        ),
        isFalse,
      );
      expect(
        MediaUrlGuard.isTrustedMediaDownloadUrl(
          'https://livocal.app/api/files/private/../secret',
        ),
        isFalse,
      );
    });

    test('room WebView only allows trusted relay room/join pages', () {
      expect(
        MediaUrlGuard.isTrustedRoomUrl(
          'https://livocal.app/room/demo?t=signed',
        ),
        isTrue,
      );
      expect(
        MediaUrlGuard.isTrustedRoomUrl(
          'https://livocal.app/join/signed-token',
        ),
        isTrue,
      );
      for (final bad in [
        'https://evil.example/room/demo?t=x',
        'https://livocal.app.evil.example/room/demo?t=x',
        'https://livocal.app/room/demo?next=https://evil.example',
        'http://livocal.app/room/demo?t=x',
        'https://livocal.app/admin',
        'javascript:alert(1)',
      ]) {
        expect(MediaUrlGuard.isTrustedRoomUrl(bad), isFalse, reason: bad);
      }
    });
  });

  group('DeviceStorage.sanitizeMediaFileName', () {
    test('strips directories and traversal segments', () {
      expect(
        DeviceStorage.sanitizeMediaFileName('../../data/prefs.xml'),
        'prefs.xml',
      );
      expect(
        DeviceStorage.sanitizeMediaFileName(r'..\..\databases\app.db'),
        'app.db',
      );
      expect(DeviceStorage.sanitizeMediaFileName('..'), 'file');
      expect(DeviceStorage.sanitizeMediaFileName(''), 'file');
      expect(DeviceStorage.sanitizeMediaFileName('/etc/passwd'), 'passwd');
      expect(
        DeviceStorage.sanitizeMediaFileName('a/b/../photo.jpg'),
        'photo.jpg',
      );
    });

    test('keeps extension when truncating long names', () {
      final long = '${'a' * 300}.jpg';
      final sanitized = DeviceStorage.sanitizeMediaFileName(long);
      expect(sanitized.length, lessThanOrEqualTo(180));
      expect(sanitized.endsWith('.jpg'), isTrue);
    });
  });
}
