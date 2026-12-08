import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:livocal/features/freelancer/models/freelancer_profile.dart';
import 'package:livocal/features/freelancer/widgets/profile_hero.dart';

void main() {
  testWidgets('hero fits a 360dp screen', (tester) async {
    tester.view.physicalSize = const Size(360, 800);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    final profile = FreelancerProfile(
      ownerUid: 'uid',
      slug: 'prithibi',
      displayName: 'Prithibi Ahmed',
      headline: 'Flutter developer building premium apps',
      published: true,
      ratingAvg: 4.9,
      ratingCount: 12,
      viewCount: 320,
      updatedAt: DateTime.utc(2026, 12, 8),
    );

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: SingleChildScrollView(
            padding: const EdgeInsets.all(16),
            child: ProfileHero(
              profile: profile,
              t: (key) => key,
              onPreview: () {},
              onShare: () {},
              onQr: () {},
              onGuestCall: () {},
              onEditMedia: () {},
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(tester.takeException(), isNull);
    expect(find.text('Prithibi Ahmed'), findsOneWidget);
  });

  testWidgets('hero fits 360dp in Arabic RTL with large text', (tester) async {
    tester.view.physicalSize = const Size(360, 900);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    final profile = FreelancerProfile(
      ownerUid: 'uid',
      slug: 'prithibi',
      displayName: 'Prithibi Ahmed',
      headline: 'Flutter developer building premium apps',
      published: true,
      updatedAt: DateTime.utc(2026, 12, 8),
    );

    await tester.pumpWidget(
      MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: MediaQuery(
            data: MediaQueryData(
              size: const Size(360, 900),
              textScaler: TextScaler.linear(1.5),
            ),
            child: Scaffold(
              body: SingleChildScrollView(
                padding: const EdgeInsets.all(16),
                child: ProfileHero(
                  profile: profile,
                  t: (key) => key,
                  onPreview: () {},
                  onShare: () {},
                  onQr: () {},
                  onGuestCall: () {},
                  onEditMedia: () {},
                ),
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
