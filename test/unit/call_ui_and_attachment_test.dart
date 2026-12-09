import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:livocal/features/calls/views/widgets/call_scaffold.dart';
import 'package:livocal/features/calls/views/widgets/swipe_to_answer.dart';

void main() {
  group('CallScaffold & Initials Helper Tests', () {
    test('getInitials formats two-word names to first letters uppercase', () {
      expect(CallScaffold.getInitials('John Doe'), 'JD');
      expect(CallScaffold.getInitials('rahim karim'), 'RK');
      expect(CallScaffold.getInitials('Alice Bob Charlie'), 'AB');
    });

    test('getInitials formats single-word names to first two characters', () {
      expect(CallScaffold.getInitials('Antigravity'), 'AN');
      expect(CallScaffold.getInitials('A'), 'A');
    });

    test('getInitials handles empty or whitespace-only inputs gracefully', () {
      expect(CallScaffold.getInitials(''), '?');
      expect(CallScaffold.getInitials('   '), '?');
    });

    test('getInitials handles unicode and Bengali names gracefully', () {
      final initials = CallScaffold.getInitials('রাহিম করিম');
      expect(initials.isNotEmpty, true);
    });
  });

  group('SwipeToAnswer Widget Tests', () {
    testWidgets('Renders the swipe track and answers on thumb tap',
        (tester) async {
      bool answered = false;

      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SwipeToAnswer(
              onAnswer: () {
                answered = true;
              },
              label: 'Swipe to answer (AI)',
            ),
          ),
        ),
      );

      expect(find.text('Swipe to answer (AI)'), findsOneWidget);
      expect(find.byIcon(Icons.call_rounded), findsOneWidget);

      // Tapping the thumb is the accessibility shortcut for answering.
      await tester.tap(find.byIcon(Icons.call_rounded));
      await tester.pump();
      expect(answered, true);
    });

    testWidgets('Dragging the thumb past the threshold answers',
        (tester) async {
      bool answered = false;

      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SwipeToAnswer(
              onAnswer: () {
                answered = true;
              },
              label: 'Swipe to answer',
            ),
          ),
        ),
      );

      await tester.drag(find.byType(SwipeToAnswer), const Offset(420, 0));
      await tester.pump();
      expect(answered, true);
    });
  });
}
