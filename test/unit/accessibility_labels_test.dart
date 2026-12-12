import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:livocal/shared/utils/app_localizations.dart';

void main() {
  test('core navigation and dialer controls expose semantic labels', () {
    final chat = File('lib/features/chat/views/chat.dart').readAsStringSync();
    expect(chat.contains("tooltip: AppStrings.tr(ref, 'back')"), isTrue);
    expect(chat.contains('inChatTranslationEnabled'), isTrue);

    final dialer = File(
      'lib/features/calls/views/dialer_tab.dart',
    ).readAsStringSync();
    expect(dialer.contains('Semantics('), isTrue);
    expect(dialer.contains('label: s.call'), isTrue);

    final active = File(
      'lib/features/calls/views/active_call_screen.dart',
    ).readAsStringSync();
    expect(active.contains('toggled: isActive'), isTrue);

    const labelledFiles = {
      'lib/features/auth/views/countries.dart': "'back'",
      'lib/features/chat/views/contact_profile_screen.dart': "'back'",
      'lib/features/calls/views/widgets/call_setup_sheet.dart': "'close'",
      'lib/features/calls/views/widgets/language_picker_sheet.dart': "'close'",
      'lib/features/chat/views/chat.dart': "'close'",
      'lib/features/calls/views/dialer_tab.dart': "'voiceCall'",
      'lib/features/settings/views/qr_code_screen.dart': "'shareQrCode'",
    };
    for (final entry in labelledFiles.entries) {
      final source = File(entry.key).readAsStringSync();
      expect(
        source.contains('tooltip:') && source.contains(entry.value),
        isTrue,
        reason: '${entry.key} must expose a tooltip label',
      );
    }
  });

  test('back is localized in every locale', () {
    for (final lang in AppStrings.supportedLanguages) {
      expect(AppStrings.get('back', lang).trim().isNotEmpty, isTrue);
    }
  });
}
