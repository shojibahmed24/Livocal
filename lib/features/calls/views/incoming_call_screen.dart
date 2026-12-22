import 'dart:async';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:livocal/features/calls/controllers/call_controller.dart';
import 'package:livocal/features/calls/models/call_language.dart';
import 'package:livocal/features/calls/models/call_model.dart';
import 'package:livocal/features/calls/services/call_translation_policy.dart';
import 'package:livocal/features/calls/services/translation_capabilities.dart';
import 'package:livocal/features/calls/views/widgets/call_info_pill.dart';
import 'package:livocal/features/calls/views/widgets/call_scaffold.dart';
import 'package:livocal/features/calls/views/widgets/call_setup_sheet.dart';
import 'package:livocal/features/calls/views/widgets/swipe_to_answer.dart';
import 'package:livocal/features/calls/services/call_kit_service.dart';
import 'package:livocal/features/calls/services/ringtone_manager.dart';
import 'package:livocal/features/settings/services/block_service.dart';
import 'package:livocal/shared/repositories/wallet_repository.dart';
import 'package:livocal/shared/services/screen_security.dart';
import 'package:livocal/shared/utils/abc.dart';
import 'package:livocal/shared/utils/app_localizations.dart';
import 'package:livocal/shared/utils/snackbars.dart';
import 'package:livocal/theme/app_colors.dart';
import 'package:livocal/theme/app_tokens.dart';

class IncomingCallScreen extends ConsumerStatefulWidget {
  const IncomingCallScreen({super.key, this.refreshCapabilities});

  /// Test-only override for [TranslationCapabilities.refresh].
  ///
  /// Production refreshes the shared singleton; the override lets widget tests
  /// resolve supported/unsupported without Firebase or network access. When a
  /// successful result is simulated the callback should update
  /// [TranslationCapabilities.instance] before returning `true`.
  @visibleForTesting
  final Future<bool> Function()? refreshCapabilities;

  @override
  ConsumerState<IncomingCallScreen> createState() => _IncomingCallScreenState();
}

class _IncomingCallScreenState extends ConsumerState<IncomingCallScreen>
    with SingleTickerProviderStateMixin, WidgetsBindingObserver {
  late final AnimationController _pulseController;
  bool _answerWithTranslation = false;
  bool _translationUnsupportedNoticeShown = false;
  bool _userToggledTranslation = false;
  bool _navigated = false;
  bool _ringtoneMuted = false;

  @override
  void initState() {
    super.initState();
    ScreenSecurity.enable();
    WidgetsBinding.instance.addObserver(this);
    _pulseController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1600),
    )..repeat(reverse: true);

    final activeSession = ref.read(callControllerProvider).activeSession;
    final activeTranslationEnabled =
        activeSession?.translationEnabled ?? false;
    _answerWithTranslation = activeSession != null &&
        resolveIncomingAnswerTranslation(
          callDocTranslationEnabled: activeTranslationEnabled,
          callerLang: activeSession.callerLangCode,
          myLang: activeSession.myLangCode,
        );
    // Defer the coming-soon decision until the capability refresh settles (or
    // fails back to cached/offline state); never snackbar from a stale cache.
    unawaited(_refreshCapabilitiesAndDecide());

    // Rule: foreground -> in-app screen rings; background/locked -> native
    // CallKit rings. Never both. If CallKit is already showing, dismiss it
    // when the app screen becomes visible and take over with the app ringtone.
    final isForeground =
        WidgetsBinding.instance.lifecycleState == AppLifecycleState.resumed;
    final callKit = CallKitService();
    if (isForeground) {
      if (callKit.isIncomingVisible) {
        unawaited(callKit.endAllCalls());
      }
      final callerId = ref.read(callControllerProvider).activeSession?.callerId;
      unawaited(RingtoneManager().startIncomingRingtone(contactId: callerId));
    }
  }

  Future<void> _refreshCapabilitiesAndDecide() async {
    final refresh =
        widget.refreshCapabilities ?? TranslationCapabilities.instance.refresh;
    try {
      // A false result leaves cached/offline capabilities untouched, so the
      // policy lookup below still makes a deterministic fallback decision.
      await refresh();
    } catch (e) {
      debugPrint('[IncomingCall] capability refresh failed: $e');
    }
    if (!mounted || _navigated) return;
    final session = ref.read(callControllerProvider).activeSession;
    if (session == null) return;

    final sameLanguage = CallLanguageRegistry.isSameLanguageFamily(
      session.callerLangCode,
      session.myLangCode,
    );
    final canTranslate = canTranslatePair(
      session.callerLangCode,
      session.myLangCode,
    );
    setState(() {
      if (!_userToggledTranslation) {
        _answerWithTranslation = resolveIncomingAnswerTranslation(
          callDocTranslationEnabled: session.translationEnabled,
          callerLang: session.callerLangCode,
          myLang: session.myLangCode,
        );
      } else if (!canTranslate) {
        _answerWithTranslation = false;
      }
    });
    if (!sameLanguage && !canTranslate) {
      _scheduleTranslationUnsupportedNotice();
    }
  }

  void _scheduleTranslationUnsupportedNotice() {
    if (_translationUnsupportedNoticeShown) return;
    _translationUnsupportedNoticeShown = true;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final messenger = ScaffoldMessenger.maybeOf(context);
      messenger?.showSnackBar(
        SnackBar(
          content: Text(
            AppStrings.ctx(context, 'translationNotSupportedForLanguage'),
          ),
        ),
      );
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (!mounted) return;
    final session = ref.read(callControllerProvider).activeSession;
    final isRinging =
        session != null && session.status == CallStateStatus.ringing;
    if (state == AppLifecycleState.resumed && isRinging && !_ringtoneMuted) {
      final callKit = CallKitService();
      if (callKit.isIncomingVisible) {
        unawaited(callKit.endAllCalls());
      }
      unawaited(
        RingtoneManager().startIncomingRingtone(contactId: session.callerId),
      );
    } else if (state == AppLifecycleState.paused) {
      unawaited(RingtoneManager().stopRingtone());
    }
  }

  @override
  void dispose() {
    ScreenSecurity.disable();
    WidgetsBinding.instance.removeObserver(this);
    RingtoneManager().stopRingtone();
    _pulseController.dispose();
    super.dispose();
  }

  Future<void> _acceptCall() async {
    if (_navigated) return;
    _navigated = true;
    await RingtoneManager().stopRingtone();
    final controller = ref.read(callControllerProvider.notifier);
    if (ref.read(callControllerProvider).isBrowserRoom) {
      await controller.acceptBrowserRoomCall(replaceCurrent: true);
      return;
    }
    if (!_answerWithTranslation) {
      await controller.setAudioMode(CallAudioMode.originalOnly);
    } else {
      await controller.setAudioMode(CallAudioMode.ducking);
    }
    await controller.acceptAndConnectCall(
      withTranslation: _answerWithTranslation,
    );
    if (!mounted) return;
    controller.navigateToActiveCall();
  }

  Future<void> _declineCall() async {
    if (_navigated) return;
    _navigated = true;
    await RingtoneManager().stopRingtone();
    final state = ref.read(callControllerProvider);
    if (state.isBrowserRoom) {
      await ref.read(callControllerProvider.notifier).declineBrowserRoomCall();
      if (mounted && Navigator.of(context).canPop()) {
        Navigator.of(context).pop();
      }
      return;
    }
    final callId = state.activeSession?.callId;
    if (callId != null) {
      await CallKitService().endCall(callId);
    }
    await ref.read(callControllerProvider.notifier).endCall(
          endStatus: CallStateStatus.rejected,
          isDeclined: true,
        );
    if (mounted && Navigator.of(context).canPop()) {
      Navigator.of(context).pop();
    }
  }

  bool _isCurrentRoute() => ModalRoute.of(context)?.isCurrent ?? false;

  void _popIfCurrent() {
    if (!_isCurrentRoute()) return;
    if (Navigator.of(context).canPop()) {
      Navigator.of(context).pop();
    }
  }

  void _muteRingtone() {
    if (_ringtoneMuted) return;
    HapticFeedback.lightImpact();
    RingtoneManager().stopRingtone();
    setState(() => _ringtoneMuted = true);
  }

  Future<void> _openSetupSheet() async {
    final session = ref.read(callControllerProvider).activeSession;
    final callerLang = session?.callerLangCode ?? '';
    final myLang = session?.myLangCode ?? '';
    final canTranslate = canTranslatePair(callerLang, myLang);
    await showCallSetupSheet(
      context,
      interactive: false,
      translationInteractive: canTranslate,
      initialTranslationEnabled: _answerWithTranslation,
      onTranslationChanged: (value) {
        if (!mounted || !canTranslate) return;
        _userToggledTranslation = true;
        setState(() {
          _answerWithTranslation = resolveIncomingAnswerTranslation(
            callDocTranslationEnabled: value,
            callerLang: callerLang,
            myLang: myLang,
          );
        });
      },
    );
  }

  Future<void> _showMoreMenu() async {
    final session = ref.read(callControllerProvider).activeSession;
    if (session == null) return;
    final isBrowser = ref.read(callControllerProvider).isBrowserRoom;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    await showModalBottomSheet(
      context: context,
      backgroundColor:
          isDark ? AppColors.darkSurface : AppColors.lightBackground,
      shape: const RoundedRectangleBorder(
        borderRadius:
            BorderRadius.vertical(top: Radius.circular(AppRadius.radiusLg)),
      ),
      builder: (ctx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              leading: const Icon(Icons.volume_off_rounded),
              title: Text(AppStrings.tr(ref, 'muteRingtone')),
              onTap: () {
                Navigator.pop(ctx);
                _muteRingtone();
              },
            ),
            if (!isBrowser)
              ListTile(
                leading:
                    const Icon(Icons.block_rounded, color: AppColors.error),
                title: Text(AppStrings.tr(ref, 'blockCaller')),
                onTap: () async {
                  Navigator.pop(ctx);
                  await BlockService.blockContact(
                    contactId: session.peerId,
                    contactName: session.peerName,
                    phone: session.peerPhone,
                  );
                  await _declineCall();
                },
              ),
            if (!isBrowser)
              ListTile(
                leading: const Icon(Icons.report_gmailerrorred_rounded,
                    color: AppColors.error),
                title: Text(AppStrings.tr(ref, 'reportCaller')),
                onTap: () async {
                  Navigator.pop(ctx);
                  final self = getCurrentUser();
                  if (self != null) {
                    try {
                      await FirebaseFirestore.instance
                          .collection('reports')
                          .add({
                        'reporterId': self.id,
                        'reportedUserId': session.peerId,
                        'reason': 'Incoming call report',
                        'timestamp': FieldValue.serverTimestamp(),
                      });
                    } catch (e) {
                      debugPrint('[IncomingCall] report failed: $e');
                    }
                  }
                  if (mounted) {
                    showSnackBar(
                      context: context,
                      content: AppStrings.tr(ref, 'callerReported'),
                      type: SnacBarType.info,
                    );
                  }
                },
              ),
          ],
        ),
      ),
    );
  }

  Future<void> _showDeclineWithMessage() async {
    final session = ref.read(callControllerProvider).activeSession;
    if (session == null) return;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final reply = await showModalBottomSheet<String>(
      context: context,
      backgroundColor:
          isDark ? AppColors.darkSurface : AppColors.lightBackground,
      shape: const RoundedRectangleBorder(
        borderRadius:
            BorderRadius.vertical(top: Radius.circular(AppRadius.radiusLg)),
      ),
      builder: (ctx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              title: Text(
                AppStrings.tr(ref, 'declineWithMessage'),
                style: const TextStyle(fontWeight: FontWeight.bold),
              ),
            ),
            ListTile(
              leading: const Icon(Icons.chat_bubble_outline_rounded),
              title: Text(AppStrings.tr(ref, 'cantTalkNow')),
              onTap: () =>
                  Navigator.pop(ctx, AppStrings.tr(ref, 'cantTalkNow')),
            ),
            ListTile(
              leading: const Icon(Icons.schedule_rounded),
              title: Text(AppStrings.tr(ref, 'callMeLater')),
              onTap: () =>
                  Navigator.pop(ctx, AppStrings.tr(ref, 'callMeLater')),
            ),
            ListTile(
              leading: const Icon(Icons.person_off_outlined),
              title: Text(AppStrings.tr(ref, 'wrongNumber')),
              onTap: () =>
                  Navigator.pop(ctx, AppStrings.tr(ref, 'wrongNumber')),
            ),
          ],
        ),
      ),
    );
    if (reply == null || !mounted) return;
    _navigated = true;
    await RingtoneManager().stopRingtone();
    await ref.read(callControllerProvider.notifier).declineWithMessage(reply);
    if (mounted && Navigator.of(context).canPop()) {
      Navigator.of(context).pop();
    }
  }

  @override
  Widget build(BuildContext context) {
    ref.listen<CallControllerState>(callControllerProvider, (previous, next) {
      if (!mounted) return;
      final session = next.activeSession;
      final isTerminal = session == null ||
          session.status == CallStateStatus.ended ||
          session.status == CallStateStatus.rejected ||
          session.status == CallStateStatus.missed;
      if (isTerminal) {
        // Always dismiss a stale incoming screen, even when a previous answer
        // already flipped _navigated. Only pop when this route is on top so we
        // never pop the active call screen sitting above it.
        _navigated = true;
        RingtoneManager().stopRingtone();
        final callId = previous?.activeSession?.callId;
        if (callId != null) {
          CallKitService().endCall(callId);
        }
        _popIfCurrent();
        return;
      }
      if (_navigated) return;
      if (next.isBrowserRoom) {
        if (session.status == CallStateStatus.connected) {
          _navigated = true;
          RingtoneManager().stopRingtone();
        }
        return;
      }
      if (session.status == CallStateStatus.connected) {
        _navigated = true;
        RingtoneManager().stopRingtone();
        if (_isCurrentRoute()) {
          ref.read(callControllerProvider.notifier).navigateToActiveCall();
        }
      }
    });

    final callState = ref.watch(callControllerProvider);
    final session = callState.activeSession;
    final isBrowserRoom = callState.isBrowserRoom;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final textSecondary =
        isDark ? AppColors.darkTextSecondary : AppColors.lightTextSecondary;

    final callerName =
        session?.peerName ?? AppStrings.tr(ref, 'incomingCaller');
    final callerAvatar = session?.peerAvatar ?? '';
    final callerPhone = session?.peerPhone ?? '';
    final myLang = session?.myLanguage ?? callState.myLanguage;
    final peerLang = session?.peerLanguage ?? callState.peerLanguage;
    final self = getCurrentUser();

    final minutesLine = (self != null && self.id.isNotEmpty)
        ? ref.watch(walletStreamProvider(self.id)).when(
              data: (wallet) => AppStrings.tr(
                ref,
                'minutesLeft',
                args: {'minutes': '${wallet.effectiveRemainingMinutes}'},
              ),
              loading: () => '',
              error: (_, __) => '',
            )
        : '';

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) async {
        if (didPop) return;
        debugPrint(
            '[IncomingCallScreen] Back pressed. Declining incoming call.');
        await _declineCall();
      },
      child: CallScaffold(
        peerName: callerName,
        peerAvatar: callerAvatar,
        peerPhone: callerPhone,
        statusText: AppStrings.tr(ref, 'incomingVoiceCall'),
        pulseAnimation: _pulseController,
        topActions: [
          IconButton(
            tooltip: AppStrings.tr(ref, 'muteBtn'),
            onPressed: _muteRingtone,
            icon: Icon(
              _ringtoneMuted
                  ? Icons.volume_off_rounded
                  : Icons.volume_up_rounded,
              color: isDark
                  ? AppColors.darkTextPrimary
                  : AppColors.lightTextPrimary,
            ),
          ),
          IconButton(
            tooltip: AppStrings.tr(ref, 'moreOptions'),
            onPressed: _showMoreMenu,
            icon: Icon(
              Icons.more_vert_rounded,
              color: isDark
                  ? AppColors.darkTextPrimary
                  : AppColors.lightTextPrimary,
            ),
          ),
        ],
        subStatus: CallMetaLine(
          parts: [
            AppStrings.tr(
              ref,
              isBrowserRoom ? 'browserGuest' : 'verifiedLivocalUser',
            ),
            if (minutesLine.isNotEmpty) minutesLine,
          ],
        ),
        middleWidget: CallInfoPill(
          onTap: _openSetupSheet,
          leadingIcon:
              isBrowserRoom ? Icons.public_rounded : Icons.translate_rounded,
          leadingColor: isDark ? AppColors.accent : AppColors.primary,
          children: [
            CallLangPair(
              from: peerLang.code,
              to: myLang.code,
              isDark: isDark,
            ),
            CallPillDot(isDark: isDark),
            Text(
              isBrowserRoom
                  ? AppStrings.tr(ref, 'browserGuest')
                  : _answerWithTranslation
                      ? AppStrings.tr(ref, 'callAiOnShort')
                      : AppStrings.tr(ref, 'callDirectShort'),
              style: TextStyle(
                color: isBrowserRoom || _answerWithTranslation
                    ? (isDark ? AppColors.accent : AppColors.primaryDark)
                    : AppColors.success,
                fontSize: 11.5,
                fontWeight: FontWeight.w800,
                letterSpacing: 0.2,
              ),
            ),
          ],
        ),
        bottomWidget: Padding(
          padding: const EdgeInsets.fromLTRB(22, 0, 22, 8),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Row(
                children: [
                  _DeclineButton(
                    label: AppStrings.tr(ref, 'decline'),
                    onTap: _declineCall,
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: SwipeToAnswer(
                      onAnswer: _acceptCall,
                      label: AppStrings.tr(ref, 'swipeToAnswer'),
                    ),
                  ),
                ],
              ),
              if (!isBrowserRoom) ...[
                const SizedBox(height: 8),
                TextButton(
                  onPressed: _showDeclineWithMessage,
                  style: TextButton.styleFrom(
                    foregroundColor: textSecondary,
                    minimumSize: const Size(0, 36),
                    padding: const EdgeInsets.symmetric(horizontal: 12),
                  ),
                  child: Text(
                    AppStrings.tr(ref, 'declineWithMessage'),
                    style: const TextStyle(
                      fontSize: 12.5,
                      fontWeight: FontWeight.w500,
                    ),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _DeclineButton extends StatelessWidget {
  final String label;
  final VoidCallback onTap;

  const _DeclineButton({required this.label, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      label: label,
      child: GestureDetector(
        onTap: () {
          HapticFeedback.mediumImpact();
          onTap();
        },
        child: Container(
          width: 60,
          height: 60,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            gradient: const LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              colors: [Color(0xFFFF7088), Color(0xFFEF3F5D)],
            ),
            boxShadow: [
              BoxShadow(
                color: AppColors.error.withValues(alpha: 0.35),
                blurRadius: 22,
                offset: const Offset(0, 10),
              ),
            ],
          ),
          child: const Icon(
            Icons.call_end_rounded,
            color: Colors.white,
            size: 26,
          ),
        ),
      ),
    );
  }
}
