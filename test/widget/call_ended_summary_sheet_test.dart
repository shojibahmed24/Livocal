import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:livocal/features/calls/views/widgets/call_ended_summary_sheet.dart';
import 'package:livocal/shared/models/user.dart';
import 'package:livocal/shared/models/user_wallet.dart';
import 'package:livocal/shared/repositories/wallet_repository.dart';
import 'package:livocal/shared/utils/shared_pref.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  User user(String id, String name, String phone) {
    return User(
      id: id,
      name: name,
      avatarUrl: '',
      phone: Phone(
        code: '+880',
        number: phone,
        formattedNumber: '+880$phone',
      ),
      activityStatus: UserActivityStatus.online,
    );
  }

  testWidgets('call summary fits a 320dp screen at 1.6x text', (tester) async {
    tester.view.physicalSize = const Size(320, 640);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    final media = MediaQueryData.fromView(tester.view).copyWith(
      textScaler: const TextScaler.linear(1.6),
    );

    SharedPreferences.setMockInitialValues({});
    SharedPref.instance = await SharedPreferences.getInstance();

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          walletStreamProvider('me').overrideWith(
            (ref) => Stream.value(UserWallet.newTrial()),
          ),
        ],
        child: MediaQuery(
          data: media,
          child: MaterialApp(
            home: Scaffold(
              body: CallEndedSummarySheet(
                peerUser: user('peer', 'Nargis Parveen', '1764277289'),
                currentUser: user('me', 'Shojib Ahmed', '1711111111'),
                durationSeconds: 0,
                isMissed: true,
              ),
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(tester.takeException(), isNull);
  });
}
