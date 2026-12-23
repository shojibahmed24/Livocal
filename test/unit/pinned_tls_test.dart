import 'package:flutter_test/flutter_test.dart';
import 'package:livocal/shared/services/pinned_tls.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('loads the WE1 intermediate pin set from bundled assets', (
    tester,
  ) async {
    await PinnedTls.init();
    expect(PinnedTls.contextOrNull, isNotNull);
    expect(PinnedTls.pinnedAnchorAsset, 'assets/certs/gts_we1.pem');
    expect(
      PinnedTls.gtsWe1SpkiSha256Base64,
      'kIdp6NNEd8wsugYyyIYFsi1ylMCED3hZbSR8ZFsa/A4=',
    );
  });

  test('pins only Livocal API hosts', () {
    expect(PinnedTls.shouldPin('livocal.app'), isTrue);
    expect(PinnedTls.shouldPin('www.livocal.app'), isTrue);
    expect(PinnedTls.shouldPin('firebaseio.com'), isFalse);
    expect(PinnedTls.shouldPin('res.cloudinary.com'), isFalse);
  });

  test('treats wss as TLS and resolves default ports', () {
    expect(PinnedTls.isTlsScheme('https'), isTrue);
    expect(PinnedTls.isTlsScheme('wss'), isTrue);
    expect(PinnedTls.isTlsScheme('http'), isFalse);
    expect(PinnedTls.isTlsScheme('ws'), isFalse);
    expect(
      PinnedTls.portFor(Uri.parse('wss://livocal.app/ws/live-call')),
      443,
    );
    expect(PinnedTls.portFor(Uri.parse('https://livocal.app/')), 443);
    expect(PinnedTls.portFor(Uri.parse('ws://livocal.app/ws/room')), 80);
  });
}
