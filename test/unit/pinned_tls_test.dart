import 'package:flutter_test/flutter_test.dart';
import 'package:livocal/shared/services/pinned_tls.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('loads the GTS pin set from bundled assets', (tester) async {
    await PinnedTls.init();
    expect(PinnedTls.contextOrNull, isNotNull);
  });

  test('pins only Livocal API hosts', () {
    expect(PinnedTls.shouldPin('livocal.app'), isTrue);
    expect(PinnedTls.shouldPin('www.livocal.app'), isTrue);
    expect(PinnedTls.shouldPin('firebaseio.com'), isFalse);
    expect(PinnedTls.shouldPin('res.cloudinary.com'), isFalse);
  });
}
