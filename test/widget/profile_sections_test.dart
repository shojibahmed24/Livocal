import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:livocal/features/freelancer/models/freelancer_profile.dart';
import 'package:livocal/features/freelancer/services/profile_completion.dart';
import 'package:livocal/features/freelancer/widgets/profile_completion_card.dart';
import 'package:livocal/features/freelancer/widgets/profile_sections.dart';

void main() {
  final profile = FreelancerProfile(
    ownerUid: 'uid',
    slug: 'prithibi',
    displayName: 'Prithibi',
    updatedAt: DateTime.utc(2026, 12, 8),
  );

  testWidgets('completion card fits 360dp', (tester) async {
    tester.view.physicalSize = const Size(360, 800);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: ProfileCompletionCard(
            completion: ProfileCompletion.compute(profile),
            t: (key) => key,
            onFix: () {},
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(tester.takeException(), isNull);
    expect(find.text('profileStrength'), findsOneWidget);
  });

  testWidgets('profile section cards fit 360dp', (tester) async {
    tester.view.physicalSize = const Size(360, 1200);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: SingleChildScrollView(
            padding: const EdgeInsets.all(16),
            child: ProfileSections(
              profile: profile,
              t: (key) => key,
              textColor: Colors.black,
              muted: Colors.grey,
              mutate: (_) {},
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(tester.takeException(), isNull);
    expect(find.textContaining('EXPERIENCE'), findsOneWidget);
  });
}
