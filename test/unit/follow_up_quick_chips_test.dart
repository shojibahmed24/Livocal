import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:livocal/features/freelancer/models/crm_entry.dart';
import 'package:livocal/features/freelancer/widgets/follow_up_field.dart';

void main() {
  CrmEntry entry() => CrmEntry(
        ownerUid: 'owner',
        peerUid: 'peer',
        updatedAt: DateTime.now(),
      );

  testWidgets('follow-up quick chip schedules tomorrow at 09:00',
      (tester) async {
    final record = entry();
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: FollowUpField(
            entry: record,
            t: (key) => key,
            onPick: () {},
            mutate: (change) => change(record),
          ),
        ),
      ),
    );

    await tester.tap(find.text('tomorrow'));
    await tester.pump();

    final now = DateTime.now();
    expect(
      record.followUpAt,
      DateTime(now.year, now.month, now.day + 1, 9),
    );
  });

  testWidgets('follow-up field fits at 200% text', (tester) async {
    final record = entry();
    await tester.pumpWidget(
      MaterialApp(
        home: MediaQuery(
          data: const MediaQueryData(textScaler: TextScaler.linear(2.0)),
          child: Scaffold(
            body: SingleChildScrollView(
              child: FollowUpField(
                entry: record,
                t: (key) => key,
                onPick: () {},
                mutate: (change) => change(record),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.pump();
    expect(tester.takeException(), isNull);
  });
}
