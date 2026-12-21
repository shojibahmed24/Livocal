import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:livocal/features/calls/controllers/call_controller.dart';
import 'package:livocal/features/calls/models/call_language.dart';
import 'package:livocal/features/calls/models/call_model.dart';
import 'package:livocal/features/calls/repositories/call_repository.dart';
import 'package:livocal/features/calls/services/translation_capabilities.dart';
import 'package:livocal/features/calls/views/incoming_call_screen.dart';
import 'package:livocal/features/calls/views/widgets/call_info_pill.dart';
import 'package:livocal/features/calls/views/widgets/different_language_call_sheet.dart';
import 'package:livocal/features/calls/views/widgets/language_picker_sheet.dart';
import 'package:livocal/shared/utils/app_localizations.dart';
import 'package:livocal/shared/utils/shared_pref.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _StubCallController extends CallController {
  final List<bool?> acceptedWithTranslation = <bool?>[];
  final List<CallAudioMode> audioModes = <CallAudioMode>[];

  _StubCallController({required CallSession session})
      : super(repo: CallRepository()) {
    state = state.copyWith(
      activeSession: session,
      myLangCode: session.calleeLangCode,
      peerLangCode: session.callerLangCode,
      translationEnabled: session.translationEnabled,
    );
  }

  @override
  Future<void> acceptAndConnectCall({
    bool? withTranslation,
    String? callId,
  }) async {
    acceptedWithTranslation.add(withTranslation);
  }

  @override
  Future<void> setAudioMode(CallAudioMode mode) async {
    audioModes.add(mode);
  }

  @override
  void navigateToActiveCall() {}
}

CallSession _incomingSession({required bool translationEnabled}) {
  return CallSession(
    callId: 'incoming-call-1',
    callerId: 'caller-1',
    callerName: 'Rahim',
    callerAvatar: '',
    callerPhone: '+8801700000000',
    calleeId: 'me',
    calleeName: 'Me',
    calleeAvatar: '',
    calleePhone: '+14155550000',
    callerLangCode: 'bn',
    calleeLangCode: 'en',
    translationEnabled: translationEnabled,
    status: CallStateStatus.ringing,
    isIncoming: true,
    createdAt: DateTime.now(),
  );
}

Future<void> _pumpCallSheetStarter(
  WidgetTester tester, {
  required String callerLang,
  required String calleeLang,
  required Set<String> supported,
}) async {
  await tester.pumpWidget(
    MaterialApp(
      key: UniqueKey(),
      home: Scaffold(
        body: Builder(
          builder: (context) => ElevatedButton(
            onPressed: () {
              final decision = resolveCallTranslationStart(
                callerLangCode: callerLang,
                calleeLangCode: calleeLang,
                supports: supported.contains,
              );
              maybeShowTranslationComingSoonNotice(context, decision);
            },
            child: const Text('start call'),
          ),
        ),
      ),
    ),
  );
}

Future<void> _pumpIncomingScreen(
  WidgetTester tester,
  _StubCallController controller, {
  Future<bool> Function()? refreshCapabilities,
}) async {
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        callControllerProvider.overrideWith((ref) => controller),
      ],
      child: MaterialApp(
        home: IncomingCallScreen(refreshCapabilities: refreshCapabilities),
      ),
    ),
  );
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 500));
}

Future<void> _dismissIncomingSnackBarIfAny(WidgetTester tester) async {
  final messenger = ScaffoldMessenger.maybeOf(
    tester.element(find.byType(IncomingCallScreen)),
  );
  messenger?.removeCurrentSnackBar();
  await tester.pump();
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() async {
    SharedPreferences.setMockInitialValues({'notif_call_vibrate': 'Off'});
    SharedPref.instance = await SharedPreferences.getInstance();
    TranslationCapabilities.instance.resetForTests();
  });

  tearDown(() {
    TranslationCapabilities.instance.resetForTests();
  });

  testWidgets('language picker tags only unsupported rows as coming soon',
      (tester) async {
    tester.view.physicalSize = const Size(420, 1000);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    final languages = CallLanguageRegistry.allLanguages
        .where((lang) => const {'bn', 'en', 'hi'}.contains(lang.code))
        .toList();

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Builder(
            builder: (context) => ElevatedButton(
              onPressed: () => showUniversalLanguagePicker(
                context,
                title: 'Choose language',
                selectedCode: 'en',
                languages: languages,
                unsupportedCodes: const {'bn'},
              ),
              child: const Text('open picker'),
            ),
          ),
        ),
      ),
    );

    await tester.tap(find.text('open picker'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));

    final comingSoon = AppStrings.get('translationComingSoon', 'en');
    expect(find.text(comingSoon), findsOneWidget);

    Finder rowFor(String code) {
      final lang = CallLanguageRegistry.fromCode(code);
      return find.ancestor(
        of: find.text('${lang.nativeName} (${lang.englishName})'),
        matching: find.byType(ListTile),
      );
    }

    expect(rowFor('bn'), findsOneWidget);
    expect(
      find.descendant(of: rowFor('bn'), matching: find.text(comingSoon)),
      findsOneWidget,
    );
    expect(
      find.descendant(of: rowFor('en'), matching: find.text(comingSoon)),
      findsNothing,
    );
    expect(
      find.descendant(of: rowFor('hi'), matching: find.text(comingSoon)),
      findsNothing,
    );
  });

  testWidgets('call sheet snackbar appears for a differing unsupported pair',
      (tester) async {
    final decision = resolveCallTranslationStart(
      callerLangCode: 'bn',
      calleeLangCode: 'en',
      supports: (code) => code == 'en',
    );
    expect(decision.sameLanguage, isFalse);
    expect(decision.canTranslate, isFalse);
    expect(decision.translate, isFalse);
    expect(decision.showComingSoonNotice, isTrue);

    await _pumpCallSheetStarter(
      tester,
      callerLang: 'bn',
      calleeLang: 'en',
      supported: const {'en'},
    );
    await tester.tap(find.text('start call'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 750));

    expect(
      find.text(AppStrings.get('translationNotSupportedForLanguage', 'en')),
      findsOneWidget,
    );
    await tester.pump(const Duration(seconds: 5));
    await tester.pump(const Duration(seconds: 1));
  });

  testWidgets('call sheet snackbar is hidden for a supported pair',
      (tester) async {
    final decision = resolveCallTranslationStart(
      callerLangCode: 'bn',
      calleeLangCode: 'en',
      supports: (code) => code == 'bn' || code == 'en',
    );
    expect(decision.sameLanguage, isFalse);
    expect(decision.canTranslate, isTrue);
    expect(decision.translate, isTrue);
    expect(decision.showComingSoonNotice, isFalse);

    await _pumpCallSheetStarter(
      tester,
      callerLang: 'bn',
      calleeLang: 'en',
      supported: const {'bn', 'en'},
    );
    await tester.tap(find.text('start call'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 750));

    expect(
      find.text(AppStrings.get('translationNotSupportedForLanguage', 'en')),
      findsNothing,
    );
  });

  testWidgets('call sheet snackbar is hidden for a same-language pair',
      (tester) async {
    final decision = resolveCallTranslationStart(
      callerLangCode: 'bn',
      calleeLangCode: 'bn-IN',
      supports: (code) => code == 'bn' || code == 'bn-IN',
    );
    expect(decision.sameLanguage, isTrue);
    expect(decision.canTranslate, isFalse);
    expect(decision.translate, isFalse);
    expect(decision.showComingSoonNotice, isFalse);

    await _pumpCallSheetStarter(
      tester,
      callerLang: 'bn',
      calleeLang: 'bn-IN',
      supported: const {'bn', 'bn-IN'},
    );
    await tester.tap(find.text('start call'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 750));

    expect(
      find.text(AppStrings.get('translationNotSupportedForLanguage', 'en')),
      findsNothing,
    );
  });

  test('smart call sheet wires the decision helper and snackbar helper', () {
    final source = File(
      'lib/features/calls/views/widgets/different_language_call_sheet.dart',
    ).readAsStringSync();
    final start = source.indexOf('Future<void> initiateSmartCall(');
    final helperMarker = source.indexOf('class CallTranslationStartDecision');
    expect(start, greaterThanOrEqualTo(0));
    expect(helperMarker, greaterThan(start));
    final body = source.substring(start, helperMarker);
    expect(body.contains('resolveCallTranslationStart('), isTrue);
    expect(body.contains('maybeShowTranslationComingSoonNotice('), isTrue);
    expect(
      body.contains('initialTranslationEnabled: startDecision.translate'),
      isTrue,
    );
  });

  testWidgets(
      'incoming unsupported pair answers direct with notice and disabled toggle',
      (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    TranslationCapabilities.instance.applySupportedCodes(const ['en']);
    final controller = _StubCallController(
      session: _incomingSession(translationEnabled: true),
    );

    await _pumpIncomingScreen(
      tester,
      controller,
      refreshCapabilities: () async => false,
    );

    expect(find.text(AppStrings.get('callDirectShort', 'en')), findsOneWidget);
    expect(find.text(AppStrings.get('callAiOnShort', 'en')), findsNothing);
    expect(
      find.text(AppStrings.get('translationNotSupportedForLanguage', 'en')),
      findsOneWidget,
    );

    await _dismissIncomingSnackBarIfAny(tester);

    await tester.tap(find.byType(CallInfoPill));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));

    final toggle = tester.widget<Switch>(find.byType(Switch));
    expect(toggle.value, isFalse, reason: 'unsupported pair toggle must be off');
    expect(
      toggle.onChanged,
      isNull,
      reason: 'incoming setup toggle is locked off',
    );

    await tester.tap(find.byIcon(Icons.close_rounded));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));

    await tester.tap(find.byIcon(Icons.call_rounded));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));

    expect(controller.acceptedWithTranslation, [false]);
    expect(controller.audioModes, [CallAudioMode.originalOnly]);

    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump();
  });

  testWidgets(
      'incoming supported pair answers translated when call document enables it',
      (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    TranslationCapabilities.instance.applySupportedCodes(const ['bn', 'en']);
    final controller = _StubCallController(
      session: _incomingSession(translationEnabled: true),
    );

    await _pumpIncomingScreen(
      tester,
      controller,
      refreshCapabilities: () async => false,
    );

    expect(find.text(AppStrings.get('callAiOnShort', 'en')), findsOneWidget);
    expect(find.text(AppStrings.get('callDirectShort', 'en')), findsNothing);
    expect(
      find.text(AppStrings.get('translationNotSupportedForLanguage', 'en')),
      findsNothing,
    );

    await tester.tap(find.byType(CallInfoPill));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));

    final toggle = tester.widget<Switch>(find.byType(Switch));
    expect(toggle.value, isTrue);
    expect(
      toggle.onChanged,
      isNotNull,
      reason: 'supported incoming pair toggle must be interactive',
    );

    await tester.tap(find.byType(Switch));
    await tester.pump();
    expect(tester.widget<Switch>(find.byType(Switch)).value, isFalse);

    await tester.tap(find.byIcon(Icons.close_rounded));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));

    expect(find.text(AppStrings.get('callDirectShort', 'en')), findsOneWidget);
    await tester.tap(find.byIcon(Icons.call_rounded));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));

    expect(controller.acceptedWithTranslation, [false]);
    expect(controller.audioModes, [CallAudioMode.originalOnly]);

    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump();
  });

  testWidgets(
      'incoming supported pair honors call document translation disabled',
      (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    TranslationCapabilities.instance.applySupportedCodes(const ['bn', 'en']);
    final controller = _StubCallController(
      session: _incomingSession(translationEnabled: false),
    );

    await _pumpIncomingScreen(
      tester,
      controller,
      refreshCapabilities: () async => false,
    );

    expect(find.text(AppStrings.get('callDirectShort', 'en')), findsOneWidget);
    expect(find.text(AppStrings.get('callAiOnShort', 'en')), findsNothing);
    expect(
      find.text(AppStrings.get('translationNotSupportedForLanguage', 'en')),
      findsNothing,
    );

    await tester.tap(find.byType(CallInfoPill));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));

    final toggle = tester.widget<Switch>(find.byType(Switch));
    expect(toggle.value, isFalse);
    expect(
      toggle.onChanged,
      isNotNull,
      reason: 'supported incoming pair toggle must be interactive',
    );

    await tester.tap(find.byType(Switch));
    await tester.pump();
    expect(tester.widget<Switch>(find.byType(Switch)).value, isTrue);

    await tester.tap(find.byIcon(Icons.close_rounded));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));

    expect(find.text(AppStrings.get('callAiOnShort', 'en')), findsOneWidget);
    await tester.tap(find.byIcon(Icons.call_rounded));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));

    expect(controller.acceptedWithTranslation, [true]);
    expect(controller.audioModes, [CallAudioMode.ducking]);

    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump();
  });

  testWidgets(
      'incoming cached-unsupported pair waits for refresh and enables translation',
      (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    TranslationCapabilities.instance.applySupportedCodes(const ['en']);
    final controller = _StubCallController(
      session: _incomingSession(translationEnabled: true),
    );
    final refreshCompleter = Completer<bool>();
    var refreshCalls = 0;

    await _pumpIncomingScreen(
      tester,
      controller,
      refreshCapabilities: () async {
        refreshCalls++;
        final ok = await refreshCompleter.future;
        if (ok) {
          TranslationCapabilities.instance
              .applySupportedCodes(const ['bn', 'en']);
        }
        return ok;
      },
    );

    expect(refreshCalls, 1);
    expect(
      find.text(AppStrings.get('translationNotSupportedForLanguage', 'en')),
      findsNothing,
      reason: 'cached unsupported state must not show coming-soon early',
    );

    refreshCompleter.complete(true);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));

    expect(find.text(AppStrings.get('callAiOnShort', 'en')), findsOneWidget);
    expect(find.text(AppStrings.get('callDirectShort', 'en')), findsNothing);
    expect(
      find.text(AppStrings.get('translationNotSupportedForLanguage', 'en')),
      findsNothing,
    );

    await tester.tap(find.byType(CallInfoPill));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));

    final toggle = tester.widget<Switch>(find.byType(Switch));
    expect(toggle.value, isTrue);
    expect(
      toggle.onChanged,
      isNotNull,
      reason: 'supported pair toggle becomes interactive after refresh',
    );

    await tester.tap(find.byIcon(Icons.close_rounded));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));

    await tester.tap(find.byIcon(Icons.call_rounded));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));

    expect(controller.acceptedWithTranslation, [true]);
    expect(controller.audioModes, [CallAudioMode.ducking]);

    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump();
  });

  testWidgets(
      'incoming manual toggle is preserved across a late capability refresh',
      (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    TranslationCapabilities.instance.applySupportedCodes(const ['bn', 'en']);
    final controller = _StubCallController(
      session: _incomingSession(translationEnabled: true),
    );
    final refreshCompleter = Completer<bool>();

    await _pumpIncomingScreen(
      tester,
      controller,
      refreshCapabilities: () async {
        final ok = await refreshCompleter.future;
        if (ok) {
          TranslationCapabilities.instance
              .applySupportedCodes(const ['bn', 'en']);
        }
        return ok;
      },
    );

    expect(find.text(AppStrings.get('callAiOnShort', 'en')), findsOneWidget);

    await tester.tap(find.byType(CallInfoPill));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));

    final toggle = tester.widget<Switch>(find.byType(Switch));
    expect(toggle.value, isTrue);
    expect(toggle.onChanged, isNotNull);

    await tester.tap(find.byType(Switch));
    await tester.pump();
    expect(tester.widget<Switch>(find.byType(Switch)).value, isFalse);

    await tester.tap(find.byIcon(Icons.close_rounded));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));

    refreshCompleter.complete(true);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));

    expect(find.text(AppStrings.get('callDirectShort', 'en')), findsOneWidget);
    expect(find.text(AppStrings.get('callAiOnShort', 'en')), findsNothing);
    expect(
      find.text(AppStrings.get('translationNotSupportedForLanguage', 'en')),
      findsNothing,
    );

    await tester.tap(find.byIcon(Icons.call_rounded));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));

    expect(controller.acceptedWithTranslation, [false]);
    expect(controller.audioModes, [CallAudioMode.originalOnly]);

    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump();
  });

  testWidgets(
      'incoming refresh resolving unsupported shows notice and answers direct',
      (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    TranslationCapabilities.instance
        .applySupportedCodes(const ['bn', 'en']);
    final controller = _StubCallController(
      session: _incomingSession(translationEnabled: true),
    );

    await _pumpIncomingScreen(
      tester,
      controller,
      refreshCapabilities: () async {
        TranslationCapabilities.instance.applySupportedCodes(const ['en']);
        return true;
      },
    );

    expect(find.text(AppStrings.get('callDirectShort', 'en')), findsOneWidget);
    expect(find.text(AppStrings.get('callAiOnShort', 'en')), findsNothing);
    expect(
      find.text(AppStrings.get('translationNotSupportedForLanguage', 'en')),
      findsOneWidget,
    );

    await _dismissIncomingSnackBarIfAny(tester);

    await tester.tap(find.byType(CallInfoPill));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));

    final toggle = tester.widget<Switch>(find.byType(Switch));
    expect(toggle.value, isFalse,
        reason: 'unsupported pair toggle must stay off after refresh');
    expect(toggle.onChanged, isNull);

    await tester.tap(find.byIcon(Icons.close_rounded));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));

    await tester.tap(find.byIcon(Icons.call_rounded));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));

    expect(controller.acceptedWithTranslation, [false]);
    expect(controller.audioModes, [CallAudioMode.originalOnly]);

    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump();
  });

  test('call setup sheet picker passes full registry and unsupported codes',
      () {
    final source = File(
      'lib/features/calls/views/widgets/call_setup_sheet.dart',
    ).readAsStringSync();
    expect(
      RegExp(r'languages:\s*CallLanguageRegistry\.allLanguages')
          .hasMatch(source),
      isTrue,
    );
    expect(RegExp(r'unsupportedCodes:\s*unsupportedCodes').hasMatch(source),
        isTrue);
    expect(
      source.contains('TranslationCapabilities.instance.supports('),
      isTrue,
    );
  });

  test('call setup sheet separates translation toggle from language lock', () {
    final source = File(
      'lib/features/calls/views/widgets/call_setup_sheet.dart',
    ).readAsStringSync();
    expect(source.contains('bool? translationInteractive,'), isTrue);
    expect(
      source.contains('translationInteractive ?? interactive'),
      isTrue,
      reason: 'toggle interactivity must default to the language lock state',
    );
    expect(
      RegExp(
        r'onChanged:\s*widget\.translationInteractive\s*\?\s*_setTranslation\s*:\s*null',
      ).hasMatch(source),
      isTrue,
      reason: 'AI switch must use its dedicated interactivity flag',
    );
    expect(
      RegExp(r'interactive:\s*widget\.interactive').allMatches(source).length,
      greaterThanOrEqualTo(2),
      reason: 'language rows remain locked for incoming calls',
    );
  });
}
