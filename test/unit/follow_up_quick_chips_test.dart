import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:livocal/features/freelancer/models/crm_entry.dart';
import 'package:livocal/features/freelancer/widgets/follow_up_field.dart';

void main() {
  testWidgets('follow-up quick chip schedules tomorrow at 09:00', (tester) async {
    final entry = CrmEntry(
      ownerUid: 'owner',
      peerUid: 'peer',
      updatedAt: DateTime.now(),
    );
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: FollowUpField(
            entry: entry,
            t: (key) => key,
            onPick: () {},
            mutate: (change) => change(entry),
          ),
        ),
      ),
    );

    await tester.tap(find.text('tomorrow'));
    await tester.pump();

    final now = DateTime.now();
    expect(
      entry.followUpAt,
      DateTime(now.year, now.month, now.day + 1, 9),
    );
  });
}
