import 'package:livocal/features/calls/views/widgets/different_language_call_sheet.dart';
import 'dart:async';
import 'dart:io';
import 'dart:math' as math;

import 'package:cached_network_image/cached_network_image.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:uuid/uuid.dart';
import 'package:flutter_keyboard_visibility/flutter_keyboard_visibility.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:visibility_detector/visibility_detector.dart';
import 'package:livocal/features/chat/controllers/chat_controller.dart';
import 'package:livocal/features/chat/models/message.dart';
import 'package:livocal/features/chat/views/widgets/attachment_picker.dart';
import 'package:livocal/features/chat/views/widgets/chat_backdrop.dart';
import 'package:livocal/features/chat/views/widgets/chat_date.dart';
import 'package:livocal/features/chat/views/widgets/chat_field.dart';
import 'package:livocal/features/chat/views/widgets/chat_mic.dart';
import 'package:livocal/features/chat/views/widgets/message_cards.dart';
import 'package:livocal/features/chat/views/chat_search_screen.dart';
import 'package:livocal/features/chat/views/widgets/pinned_messages_sheet.dart';
import 'package:livocal/features/chat/views/widgets/scroll_btn.dart';
import 'package:livocal/features/chat/views/widgets/voice_recorder.dart';
import 'package:livocal/features/settings/services/block_service.dart';
import 'package:livocal/shared/models/user.dart';
import 'package:livocal/shared/repositories/firebase_firestore.dart';
import 'package:livocal/shared/repositories/isar_db.dart';
import 'package:livocal/shared/services/screen_security.dart';
import 'package:livocal/shared/utils/abc.dart';
import 'package:livocal/shared/utils/app_dialog.dart';
import 'package:livocal/shared/utils/app_localizations.dart';
import 'package:livocal/shared/services/mute_service.dart';
import 'package:livocal/shared/utils/shared_pref.dart';
import 'package:livocal/shared/widgets/bottom_inset.dart';
import 'package:livocal/shared/widgets/shimmer_skeleton.dart';
import 'package:livocal/theme/app_tokens.dart';
import 'package:livocal/theme/color_theme.dart';
import 'package:livocal/theme/theme.dart';
import 'package:livocal/shared/utils/snackbars.dart';

import '../../../shared/widgets/emoji_picker.dart';
import 'package:livocal/features/calls/models/call_language.dart';
import 'package:livocal/features/calls/repositories/call_repository.dart';
import 'contact_profile_screen.dart';
import 'widgets/chat_translation_sheet.dart';
import 'widgets/send_payment_sheet.dart';
import 'widgets/swipe_to_reply.dart';
import 'package:livocal/features/freelancer/views/client_details_sheet.dart';
import 'package:livocal/features/freelancer/views/invoice_editor_screen.dart';
import 'package:livocal/features/freelancer/views/proposal_screen.dart';
import 'package:livocal/features/freelancer/services/invoice_service.dart';
import 'package:livocal/features/freelancer/services/quick_reply_service.dart';
import 'package:livocal/features/freelancer/views/quick_replies_sheet.dart';
import 'widgets/unread_banner.dart';

class ChatPage extends ConsumerStatefulWidget {
  final User self;
  final User other;
  final String otherUserContactName;

  const ChatPage({
    super.key,
    required this.self,
    required this.other,
    required this.otherUserContactName,
  });

  @override
  ConsumerState<ChatPage> createState() => _ChatPageState();
}

class _ChatPageState extends ConsumerState<ChatPage> {
  @override
  void initState() {
    // Chat content is private: block screenshots, recording and the
    // app-switcher preview while this screen (or a viewer opened from it) is up.
    ScreenSecurity.enable();
    ref
        .read(chatControllerProvider.notifier)
        .initUsers(widget.self, widget.other, widget.otherUserContactName);
    super.initState();
  }

  @override
  void dispose() {
    ScreenSecurity.disable();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final self = widget.self;
    final other = widget.other;

    return Platform.isAndroid
        ? PopScope(
            canPop: false,
            onPopInvokedWithResult: (didPop, result) async {
              if (!ref.read(chatControllerProvider).showEmojiPicker) {
                Navigator.pop(context);
                return;
              }

              ref
                  .read(chatControllerProvider.notifier)
                  .setShowEmojiPicker(false);
            },
            child: _build(self, other, context),
          )
        : _build(self, other, context);
  }

  /// Shows the translation pair (e.g. `বাংলা ⇄ English`) in the header when
  /// in-chat translation is on, otherwise the online presence dot. Tapping the
  /// chip opens the translation settings sheet.
  Widget _buildStatusOrLanguageChip(
    BuildContext context,
    User other,
    Color fg,
  ) {
    final settings = CallRepository.getPeerTranslationSettings(
      peerId: other.id,
      peerName: widget.otherUserContactName,
      peerPhone: other.phone.getFormattedNumber(),
    );

    if (settings.isEffectivelyTranslated) {
      final mine = CallLanguageRegistry.fromCode(settings.myLangCode);
      final peer = CallLanguageRegistry.fromCode(settings.peerLangCode);
      return InkWell(
        borderRadius: BorderRadius.circular(8),
        onTap: () {
          showInChatTranslationSheet(
            context: context,
            peerName: widget.otherUserContactName,
            peerId: other.id,
            onSettingsChanged: () {
              if (mounted) setState(() {});
            },
          );
        },
        child: Container(
          margin: const EdgeInsets.only(top: 2),
          padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
          decoration: BoxDecoration(
            color: const Color(0xFF00D4C8).withValues(alpha: 0.16),
            borderRadius: BorderRadius.circular(8),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(
                Icons.translate_rounded,
                size: 11,
                color: Color(0xFF00D4C8),
              ),
              const SizedBox(width: 4),
              Text(
                '${mine.nativeName} ⇄ ${peer.nativeName}',
                style: TextStyle(
                  fontSize: 10.5,
                  height: 1.2,
                  fontWeight: FontWeight.w600,
                  color: fg.withValues(alpha: 0.9),
                ),
              ),
            ],
          ),
        ),
      );
    }

    return StreamBuilder<UserActivityStatus>(
      stream: ref
          .read(firebaseFirestoreRepositoryProvider)
          .userActivityStatusStream(userId: other.id),
      builder: (context, snapshot) {
        if (!snapshot.hasData) {
          return const SizedBox.shrink();
        }

        return snapshot.data!.value == 'Online'
            ? Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Container(
                    width: 6,
                    height: 6,
                    decoration: const BoxDecoration(
                      color: AppColors.accent,
                      shape: BoxShape.circle,
                    ),
                  ),
                  const SizedBox(width: 4),
                  Text(
                    AppStrings.tr(ref, 'online'),
                    style: Theme.of(context).custom.textTheme.caption.copyWith(
                          color: fg.withValues(alpha: 0.65),
                          fontSize: 12,
                        ),
                  ),
                ],
              )
            : const SizedBox.shrink();
      },
    );
  }

  Widget _build(User self, User other, BuildContext context) {
    final recordingState = ref.watch(
      chatControllerProvider.select((chatState) => chatState.recordingState),
    );
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final appBarBg = isDark
        ? AppColors.darkSurface.withValues(alpha: 0.88)
        : Colors.white.withValues(alpha: 0.92);
    final appBarFg =
        isDark ? AppColors.darkTextPrimary : AppColors.lightTextPrimary;

    return Scaffold(
      resizeToAvoidBottomInset: false,
      appBar: AppBar(
        backgroundColor: appBarBg,
        foregroundColor: appBarFg,
        scrolledUnderElevation: 0,
        elevation: 0,
        iconTheme: IconThemeData(color: appBarFg),
        actionsIconTheme: IconThemeData(color: appBarFg),
        titleSpacing: 0.0,
        title: InkWell(
          borderRadius: BorderRadius.circular(8),
          onTap: () {
            Navigator.of(context).push(
              MaterialPageRoute(
                builder: (_) => ContactProfileScreen(
                  self: self,
                  other: other,
                  contactName: widget.otherUserContactName,
                ),
              ),
            );
          },
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 4.0, horizontal: 2.0),
            child: Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(1.5),
                  decoration: const BoxDecoration(
                    shape: BoxShape.circle,
                    gradient: AppColors.brandGradient,
                  ),
                  child: CircleAvatar(
                    maxRadius: 18,
                    backgroundImage: other.avatarUrl.isNotEmpty
                        ? CachedNetworkImageProvider(other.avatarUrl)
                        : const AssetImage('assets/images/avatar.png')
                            as ImageProvider,
                  ),
                ),
                const SizedBox(
                  width: 8.0,
                ),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Flexible(
                            child: Text(
                              widget.otherUserContactName,
                              style: Theme.of(context)
                                  .custom
                                  .textTheme
                                  .titleMedium
                                  .copyWith(
                                    color: appBarFg,
                                    fontWeight: FontWeight.w600,
                                  ),
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                          if (MuteService.isContactMuted(other.id)) ...[
                            const SizedBox(width: 4),
                            Icon(
                              Icons.volume_off_rounded,
                              size: 14,
                              color: appBarFg.withValues(alpha: 0.7),
                            ),
                          ],
                        ],
                      ),
                      _buildStatusOrLanguageChip(context, other, appBarFg),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
        leadingWidth: 36.0,
        leading: IconButton(
          tooltip: AppStrings.tr(ref, 'back'),
          onPressed: () =>
              ref.read(chatControllerProvider.notifier).navigateToHome(context),
          icon: Icon(
            Icons.arrow_back,
            size: 24,
            color: appBarFg,
          ),
        ),
        actions: [
          Builder(
            builder: (context) {
              final isTransEnabled = SharedPref.instance.getBool(
                    'chat_trans_${widget.other.id}_enabled',
                  ) ??
                  false;
              return IconButton(
                tooltip: AppStrings.tr(
                  ref,
                  isTransEnabled
                      ? 'inChatTranslationEnabled'
                      : 'inChatTranslationDisabled',
                ),
                onPressed: () {
                  showInChatTranslationSheet(
                    context: context,
                    peerName: widget.otherUserContactName,
                    peerId: widget.other.id,
                    onSettingsChanged: () {
                      setState(() {});
                    },
                  );
                },
                icon: Stack(
                  alignment: Alignment.center,
                  children: [
                    Icon(
                      Icons.translate_rounded,
                      size: 24,
                      color:
                          isTransEnabled ? const Color(0xFF00D4C8) : appBarFg,
                    ),
                    if (isTransEnabled)
                      Positioned(
                        right: 0,
                        top: 2,
                        child: Container(
                          width: 8,
                          height: 8,
                          decoration: const BoxDecoration(
                            shape: BoxShape.circle,
                            color: Color(0xFF00D4C8),
                          ),
                        ),
                      ),
                  ],
                ),
              );
            },
          ),
          IconButton(
            tooltip: AppStrings.tr(ref, 'voiceCall'),
            onPressed: recordingState == RecordingState.notRecording
                ? () async {
                    if (BlockService.isBlocked(other.id)) {
                      final unblock = await showAppDialog<bool>(
                        context: context,
                        title: AppStrings.tr(ref, 'unblockToCallTitle'),
                        icon: Icons.block_flipped,
                        iconColor: Colors.redAccent,
                        contentText: AppStrings.tr(
                          ref,
                          'unblockToCallBody',
                          args: {'name': widget.otherUserContactName},
                        ),
                        actions: [
                          AppDialogAction(
                            label: 'CANCEL',
                            onPressed: () => Navigator.pop(context, false),
                          ),
                          AppDialogAction(
                            label: 'UNBLOCK',
                            isPrimary: true,
                            onPressed: () => Navigator.pop(context, true),
                          ),
                        ],
                      );
                      if (unblock == true && context.mounted) {
                        try {
                          await BlockService.unblockContact(other.id);
                          setState(() {});
                        } catch (e) {
                          if (context.mounted) {
                            showSnackBar(
                              context: context,
                              content:
                                  'Failed to unblock. Please check connection.',
                              type: SnacBarType.error,
                            );
                          }
                        }
                      }
                      return;
                    }
                    initiateSmartCall(
                      context,
                      ref,
                      caller: self,
                      callee: other,
                      calleeDisplayName: widget.otherUserContactName,
                    );
                  }
                : null,
            icon: Icon(
              Icons.call,
              color: appBarFg,
              size: 24,
            ),
          ),
          PopupMenuButton<String>(
            icon: Icon(
              Icons.more_vert,
              color: appBarFg,
              size: 26,
            ),
            onSelected: (value) async {
              switch (value) {
                case 'view_contact':
                  Navigator.of(context).push(
                    MaterialPageRoute(
                      builder: (_) => ContactProfileScreen(
                        self: self,
                        other: other,
                        contactName: widget.otherUserContactName,
                      ),
                    ),
                  );
                  break;
                case 'client_details':
                  showClientDetailsSheet(
                    context,
                    ownerUid: self.id,
                    peerUid: other.id,
                    peerName: widget.otherUserContactName,
                  );
                  break;
                case 'invoice':
                  Navigator.of(context).push(
                    MaterialPageRoute(
                      builder: (_) => InvoiceEditorScreen(
                        user: self,
                        clientUid: other.id,
                        clientName: widget.otherUserContactName,
                      ),
                    ),
                  );
                  break;
                case 'proposal':
                  Navigator.of(context).push(
                    MaterialPageRoute(
                      builder: (_) => ProposalScreen(
                        user: self,
                        clientUid: other.id,
                        clientName: widget.otherUserContactName,
                      ),
                    ),
                  );
                  break;
                case 'search':
                  Navigator.of(context).push(
                    MaterialPageRoute(
                      builder: (_) => ChatSearchScreen(
                        self: self,
                        other: other,
                      ),
                    ),
                  );
                  break;
                case 'pinned_messages':
                  showPinnedMessagesSheet(
                    context,
                    self: self,
                    other: other,
                  );
                  break;
                case 'clear_chat':
                  final confirmed = await showAppDialog<bool>(
                    context: context,
                    title: AppStrings.tr(ref, 'clearChatTitle'),
                    contentText: AppStrings.tr(ref, 'clearChatBody'),
                    icon: Icons.delete_sweep_outlined,
                    iconColor: Colors.redAccent,
                    actions: [
                      AppDialogAction(
                        label: 'CANCEL',
                        onPressed: () => Navigator.pop(context, false),
                      ),
                      AppDialogAction(
                        label: AppStrings.tr(ref, 'clearChatAction'),
                        isDestructive: true,
                        onPressed: () => Navigator.pop(context, true),
                      ),
                    ],
                  );
                  if (confirmed == true && context.mounted) {
                    final chatId = getChatId(self.id, other.id);
                    await IsarDb.deleteChat(chatId);
                    if (context.mounted) {
                      showSnackBar(
                        context: context,
                        content: AppStrings.tr(ref, 'chatCleared'),
                        type: SnacBarType.info,
                      );
                    }
                  }
                  break;
                case 'mute':
                  final currentlyMuted = MuteService.isContactMuted(other.id);
                  if (currentlyMuted) {
                    await MuteService.unmuteContact(other.id);
                    if (context.mounted) {
                      setState(() {});
                      showSnackBar(
                        context: context,
                        content:
                            'Notifications unmuted for ${widget.otherUserContactName}',
                        type: SnacBarType.info,
                      );
                    }
                  } else {
                    final options = ['8 hours', '1 week', 'Always'];
                    String selectedOpt = 'Always';
                    final confirmed = await showAppDialog<bool>(
                      context: context,
                      title: AppStrings.tr(ref, 'muteNotifications'),
                      icon: Icons.volume_off_rounded,
                      iconColor: AppColors.primary,
                      content: RadioGroup<String>(
                        groupValue: selectedOpt,
                        onChanged: (val) {
                          if (val != null) selectedOpt = val;
                        },
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: options
                              .map(
                                (opt) => RadioListTile<String>(
                                  title: Text(
                                    AppStrings.tr(
                                      ref,
                                      switch (opt) {
                                        '8 hours' => 'mute8Hours',
                                        '1 week' => 'mute1Week',
                                        _ => 'muteAlways',
                                      },
                                    ),
                                  ),
                                  value: opt,
                                ),
                              )
                              .toList(),
                        ),
                      ),
                      actions: [
                        AppDialogAction(
                          label: 'CANCEL',
                          onPressed: () => Navigator.pop(context, false),
                        ),
                        AppDialogAction(
                          label: 'OK',
                          isPrimary: true,
                          onPressed: () => Navigator.pop(context, true),
                        ),
                      ],
                    );
                    if (confirmed == true && context.mounted) {
                      await MuteService.muteContact(
                        contactId: other.id,
                        duration: selectedOpt,
                      );
                      if (context.mounted) {
                        setState(() {});
                        showSnackBar(
                          context: context,
                          content: AppStrings.tr(
                            ref,
                            'notificationsMuted',
                            args: {
                              'duration': AppStrings.tr(
                                ref,
                                switch (selectedOpt) {
                                  '8 hours' => 'mute8Hours',
                                  '1 week' => 'mute1Week',
                                  _ => 'muteAlways',
                                },
                              ),
                            },
                          ),
                          type: SnacBarType.info,
                        );
                      }
                    }
                  }
                  break;
              }
            },
            itemBuilder: (context) {
              final isMuted = MuteService.isContactMuted(other.id);
              return [
                PopupMenuItem(
                  value: 'search',
                  child: Text(AppStrings.tr(ref, 'searchInChat')),
                ),
                PopupMenuItem(
                  value: 'pinned_messages',
                  child: Text(AppStrings.tr(ref, 'pinnedMessages')),
                ),
                PopupMenuItem(
                  value: 'view_contact',
                  child: Text(AppStrings.tr(ref, 'viewContact')),
                ),
                PopupMenuItem(
                  value: 'client_details',
                  child: Row(
                    children: [
                      const Icon(Icons.work_outline_rounded, size: 18),
                      const SizedBox(width: 10),
                      Text(AppStrings.tr(ref, 'clientDetails')),
                    ],
                  ),
                ),
                PopupMenuItem(
                  value: 'invoice',
                  child: Row(
                    children: [
                      const Icon(Icons.receipt_long_outlined, size: 18),
                      const SizedBox(width: 10),
                      Text(AppStrings.tr(ref, 'invoice')),
                    ],
                  ),
                ),
                PopupMenuItem(
                  value: 'proposal',
                  child: Row(
                    children: [
                      const Icon(Icons.auto_awesome_outlined, size: 18),
                      const SizedBox(width: 10),
                      Text(AppStrings.tr(ref, 'proposal')),
                    ],
                  ),
                ),
                PopupMenuItem(
                  value: 'mute',
                  child: Text(
                    isMuted
                        ? AppStrings.tr(ref, 'unmuteNotifications')
                        : AppStrings.tr(ref, 'muteNotifications'),
                  ),
                ),
                const PopupMenuDivider(),
                PopupMenuItem(
                  value: 'clear_chat',
                  child: Text(
                    AppStrings.tr(ref, 'clearChat'),
                    style: const TextStyle(color: Colors.redAccent),
                  ),
                ),
              ];
            },
          ),
        ],
      ),
      body: Builder(
        builder: (context) {
          final wp =
              SharedPref.instance.getString('chat_wallpaper') ?? 'Default';
          BoxDecoration bgDecoration;
          if (wp.startsWith('color_')) {
            final colorInt =
                int.tryParse(wp.replaceFirst('color_', '')) ?? 0xFF0A0F1E;
            bgDecoration = BoxDecoration(color: Color(colorInt));
          } else if (wp != 'Default' && File(wp).existsSync()) {
            bgDecoration = BoxDecoration(
              image: DecorationImage(
                image: FileImage(File(wp)),
                fit: BoxFit.cover,
              ),
            );
          } else {
            // Default wallpaper: Livocal's own gradient backdrop instead of the
            // WhatsApp-style doodle image.
            bgDecoration = const BoxDecoration(color: Colors.transparent);
          }

          return ChatBackdrop(
            child: Container(
              decoration: bgDecoration,
              child: Column(
                children: [
                  Expanded(
                    child: Platform.isIOS
                        ? GestureDetector(
                            onTap: () {
                              SystemChannels.textInput.invokeMethod(
                                "TextInput.hide",
                              );
                              ref
                                  .read(chatControllerProvider.notifier)
                                  .setShowEmojiPicker(false);
                            },
                            child: const ChatStream(),
                          )
                        : const ChatStream(),
                  ),
                  const SizedBox(
                    height: 4.0,
                  ),
                  Builder(
                    builder: (context) {
                      final isBlocked = BlockService.isBlocked(other.id);
                      if (isBlocked) {
                        final isDark =
                            Theme.of(context).brightness == Brightness.dark;
                        return Container(
                          width: double.infinity,
                          margin: const EdgeInsets.symmetric(
                              horizontal: 16, vertical: 8),
                          padding: const EdgeInsets.symmetric(
                              vertical: 14, horizontal: 16),
                          decoration: BoxDecoration(
                            color:
                                isDark ? const Color(0xFF16203A) : Colors.white,
                            borderRadius: BorderRadius.circular(12),
                            boxShadow: [
                              BoxShadow(
                                color: Colors.black.withValues(alpha: 0.08),
                                blurRadius: 4,
                                offset: const Offset(0, 2),
                              ),
                            ],
                          ),
                          child: InkWell(
                            onTap: () async {
                              final unblock = await showAppDialog<bool>(
                                context: context,
                                title:
                                    'Unblock ${widget.otherUserContactName}?',
                                icon: Icons.lock_open_rounded,
                                iconColor: AppColors.primary,
                                contentText:
                                    'Unblocked contacts will be able to send you messages and call you.',
                                actions: [
                                  AppDialogAction(
                                    label: 'CANCEL',
                                    onPressed: () =>
                                        Navigator.pop(context, false),
                                  ),
                                  AppDialogAction(
                                    label: 'UNBLOCK',
                                    isPrimary: true,
                                    onPressed: () =>
                                        Navigator.pop(context, true),
                                  ),
                                ],
                              );
                              if (unblock == true && context.mounted) {
                                try {
                                  await BlockService.unblockContact(other.id);
                                  setState(() {});
                                } catch (e) {
                                  if (context.mounted) {
                                    showSnackBar(
                                      context: context,
                                      content:
                                          'Failed to unblock. Please check connection.',
                                      type: SnacBarType.error,
                                    );
                                  }
                                }
                              }
                            },
                            child: Row(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                const Icon(Icons.block,
                                    size: 18, color: Colors.redAccent),
                                const SizedBox(width: 8),
                                Text(
                                  AppStrings.tr(ref, 'blockedTapToUnblock'),
                                  textAlign: TextAlign.center,
                                  style: TextStyle(
                                    color: isDark
                                        ? Colors.white70
                                        : Colors.black87,
                                    fontWeight: FontWeight.w600,
                                    fontSize: 13.5,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        );
                      }
                      return ChatInputContainer(
                        self: self,
                        other: other,
                        otherUserContactName: widget.otherUserContactName,
                      );
                    },
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }
}

class ChatInputContainer extends ConsumerStatefulWidget {
  const ChatInputContainer({
    super.key,
    required this.self,
    required this.other,
    required this.otherUserContactName,
  });

  final User self;
  final User other;
  final String otherUserContactName;

  @override
  ConsumerState<ChatInputContainer> createState() => _ChatInputContainerState();
}

class _ChatInputContainerState extends ConsumerState<ChatInputContainer>
    with WidgetsBindingObserver {
  double keyboardHeight =
      SharedPref.instance.getDouble('keyboardHeight') ?? 300.0;
  bool isKeyboardVisible = false;
  late final StreamSubscription<bool> _keyboardSubscription;

  @override
  void initState() {
    ref.read(chatControllerProvider.notifier).initRecorder();
    _keyboardSubscription =
        KeyboardVisibilityController().onChange.listen((isVisible) async {
      isKeyboardVisible = isVisible;
      if (isVisible) {
        ref.read(chatControllerProvider.notifier).setShowEmojiPicker(false);
      }
      setState(() {});
    });

    super.initState();
  }

  @override
  void dispose() async {
    super.dispose();
    _keyboardSubscription.cancel();
  }

  void switchKeyboards() async {
    final showEmojiPicker = ref.read(chatControllerProvider).showEmojiPicker;

    if (!showEmojiPicker && !isKeyboardVisible) {
      ref.read(chatControllerProvider.notifier).setShowEmojiPicker(true);
    } else if (showEmojiPicker) {
      ref.read(chatControllerProvider).fieldFocusNode.requestFocus();
      SystemChannels.textInput.invokeMethod('TextInput.show');
      Future.delayed(const Duration(milliseconds: 300), () {
        if (!mounted || showEmojiPicker) return;
        ref.read(chatControllerProvider.notifier).setShowEmojiPicker(false);
      });
    } else if (isKeyboardVisible) {
      SystemChannels.textInput.invokeMethod('TextInput.hide');
      ref.read(chatControllerProvider.notifier).setShowEmojiPicker(true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final colorTheme = Theme.of(context).custom.colorTheme;
    final hideElements = ref.watch(
      chatControllerProvider.select((s) => s.hideElements),
    );
    final recordingState = ref.watch(
      chatControllerProvider.select((s) => s.recordingState),
    );
    final showEmojiPicker = ref.watch(
      chatControllerProvider.select((s) => s.showEmojiPicker),
    );
    final replyingMessage = ref.watch(
      chatControllerProvider.select((s) => s.replyingMessage),
    );

    final systemBottomPadding = MediaQuery.of(context).padding.bottom;
    final systemViewPaddingBottom = MediaQuery.of(context).viewPadding.bottom;
    final gestureInset = math.max(systemBottomPadding, systemViewPaddingBottom);
    final dynamicBottomPadding = isKeyboardVisible
        ? 6.0
        : (gestureInset > 0
            ? gestureInset + 4.0
            : (Platform.isAndroid ? 10.0 : 24.0));

    return Theme(
      data: Theme.of(context).copyWith(
        iconTheme: IconThemeData(
            color: Theme.of(context).brightness == Brightness.light
                ? colorTheme.greyColor
                : colorTheme.iconColor),
      ),
      child: AvoidBottomInset(
        padding: EdgeInsets.only(bottom: dynamicBottomPadding),
        conditions: [showEmojiPicker],
        offstage: Offstage(
          offstage: !showEmojiPicker,
          child: CustomEmojiPicker(
            afterEmojiPlaced: (emoji) => ref
                .read(chatControllerProvider.notifier)
                .onTextChanged(emoji.emoji),
            textController: ref.read(chatControllerProvider).messageController,
          ),
        ),
        child: recordingState != RecordingState.recordingLocked &&
                recordingState != RecordingState.paused
            ? Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (replyingMessage != null)
                    _buildReplyingBanner(
                      replyingMessage,
                      colorTheme,
                      Theme.of(context).brightness == Brightness.dark,
                    ),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(8.0, 2.0, 8.0, 8.0),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.end,
                      children: [
                        Expanded(
                          child: recordingState == RecordingState.notRecording
                              ? _buildChatField(
                                  showEmojiPicker,
                                  context,
                                  hideElements,
                                  colorTheme,
                                )
                              : const VoiceRecorderField(),
                        ),
                        const SizedBox(
                          width: 4.0,
                        ),
                        hideElements
                            ? InkWell(
                                onTap: () async {
                                  HapticFeedback.lightImpact();
                                  ref
                                      .read(chatControllerProvider.notifier)
                                      .onSendBtnPressed(
                                        ref,
                                        widget.self,
                                        widget.other,
                                      );
                                },
                                child: Container(
                                  width: 48,
                                  height: 48,
                                  decoration: BoxDecoration(
                                    shape: BoxShape.circle,
                                    gradient: AppColors.brandGradient,
                                    boxShadow: [
                                      BoxShadow(
                                        color: AppColors.primary
                                            .withValues(alpha: 0.32),
                                        blurRadius: 12,
                                        offset: const Offset(0, 4),
                                      ),
                                    ],
                                  ),
                                  child: const Icon(
                                    Icons.send_rounded,
                                    color: Colors.white,
                                    size: 21,
                                  ),
                                ),
                              )
                            : const ChatInputMic(),
                      ],
                    ),
                  ),
                ],
              )
            : const VoiceRecorder(),
      ),
    );
  }

  Widget _buildReplyingBanner(
    Message replyMsg,
    ColorTheme colorTheme,
    bool isDark,
  ) {
    final isSelf = replyMsg.senderId == widget.self.id;
    final senderName = isSelf ? 'You' : widget.otherUserContactName;
    String snippet = replyMsg.content.trim();
    if (snippet.startsWith('💬 Replying to @')) {
      final idx = snippet.indexOf('\n');
      if (idx != -1) snippet = snippet.substring(idx + 1).trim();
    }
    if (snippet.isEmpty && replyMsg.attachment != null) {
      snippet = replyMsg.attachment!.fileName.isNotEmpty
          ? replyMsg.attachment!.fileName
          : replyMsg.attachment!.type.name;
    }

    return Container(
      margin: const EdgeInsets.only(bottom: 6.0),
      padding: const EdgeInsets.symmetric(horizontal: 12.0, vertical: 8.0),
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF16203A) : const Color(0xFFEFEFEF),
        borderRadius: BorderRadius.circular(12.0),
        border: const Border(
          left: BorderSide(
            color: AppColors.primary,
            width: 4.0,
          ),
        ),
      ),
      child: Row(
        children: [
          const Icon(Icons.reply_rounded, size: 20, color: AppColors.primary),
          const SizedBox(width: 8),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  senderName,
                  style: const TextStyle(
                    fontWeight: FontWeight.bold,
                    fontSize: 13,
                    color: AppColors.primary,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  snippet,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 13,
                    color: isDark ? Colors.white70 : Colors.black87,
                  ),
                ),
              ],
            ),
          ),
          IconButton(
            tooltip: AppStrings.tr(ref, 'close'),
            icon: const Icon(Icons.close_rounded, size: 18),
            splashRadius: 16,
            padding: EdgeInsets.zero,
            constraints: const BoxConstraints(),
            onPressed: () {
              ref.read(chatControllerProvider.notifier).clearReplyingMessage();
            },
          ),
        ],
      ),
    );
  }

  ChatField _buildChatField(bool showEmojiPicker, BuildContext context,
      bool hideElements, ColorTheme colorTheme) {
    return ChatField(
        leading: GestureDetector(
          onTap: switchKeyboards,
          child: Icon(
            !showEmojiPicker ? Icons.emoji_emotions : Icons.keyboard,
            size: 26.0,
          ),
        ),
        focusNode: ref.read(chatControllerProvider).fieldFocusNode,
        onTextChanged: (value) =>
            ref.read(chatControllerProvider.notifier).onTextChanged(value),
        onSubmitted: (value) {
          if (value.trim().isNotEmpty) {
            HapticFeedback.lightImpact();
            ref.read(chatControllerProvider.notifier).onSendBtnPressed(
                  ref,
                  widget.self,
                  widget.other,
                );
          }
        },
        textController: ref.read(chatControllerProvider).messageController,
        actions: [
          Semantics(
            button: true,
            label: AppStrings.tr(ref, 'quickReplies'),
            child: InkWell(
              onTap: _insertQuickReply,
              child: const SizedBox(
                width: 36,
                height: 44,
                child: Center(
                  child: Icon(Icons.bolt_rounded, size: 23),
                ),
              ),
            ),
          ),
          Semantics(
            button: true,
            label: AppStrings.tr(ref, 'attachFile'),
            child: InkWell(
              onTap: () {
                onAttachmentsIconPressed(
                  context,
                );
              },
              child: SizedBox(
                width: 36,
                height: 44,
                child: Center(
                  child: Transform.rotate(
                    angle: -0.8,
                    child: const Icon(
                      Icons.attach_file_rounded,
                      size: 24.0,
                    ),
                  ),
                ),
              ),
            ),
          ),
          if (!hideElements)
            Semantics(
              button: true,
              label: AppStrings.tr(ref, 'camera'),
              child: InkWell(
                onTap: () {
                  ref
                      .read(
                        chatControllerProvider.notifier,
                      )
                      .navigateToCameraView(context);
                },
                child: const SizedBox(
                  width: 36,
                  height: 44,
                  child: Center(
                    child: Icon(
                      Icons.camera_alt_rounded,
                      size: 23.0,
                    ),
                  ),
                ),
              ),
            ),
        ]);
  }

  /// Inserts a saved freelancer template into the composer.
  Future<void> _insertQuickReply() async {
    final lang = Localizations.localeOf(context).languageCode;
    await QuickReplyService.ensureSeeded(widget.self.id, lang);
    if (!mounted) return;

    final body = await showQuickRepliesSheet(
      context,
      ownerUid: widget.self.id,
      langCode: lang,
    );
    if (body == null || !mounted) return;

    final controller = ref.read(chatControllerProvider).messageController;
    final next =
        controller.text.trim().isEmpty ? body : '${controller.text} $body';
    controller.text = next;
    controller.selection = TextSelection.collapsed(offset: next.length);
    ref.read(chatControllerProvider.notifier).onTextChanged(next);
  }

  /// Payment lives in the attachment sheet now: the composer only keeps the
  /// attach and camera icons so narrow screens are not crowded.
  void _openPaymentSheet(BuildContext context) {
    showSendPaymentSheet(
      context: context,
      self: widget.self,
      other: widget.other,
      contactName: widget.otherUserContactName,
      onPaymentConfirmed: (amount, note,
          [method, txId, paymentRecordId, clientMessageId, displayAmount]) {
        final methodStr =
            (method != null && method.isNotEmpty) ? ' via $method' : '';
        final refStr = (txId != null && txId.isNotEmpty) ? ' (Ref: $txId)' : '';
        final idStr = (paymentRecordId != null && paymentRecordId.isNotEmpty)
            ? ' [id:$paymentRecordId]'
            : '';
        final noteStr = note.isNotEmpty ? '\nNote: $note' : '';
        final shownAmount = (displayAmount != null && displayAmount.isNotEmpty)
            ? '৳$displayAmount'
            : '\$$amount';
        final paymentMsg =
            '💰 Payment sent: $shownAmount$methodStr$refStr$idStr$noteStr';
        ref.read(chatControllerProvider.notifier).sendMessageNoAttachments(
              Message(
                id: clientMessageId ?? const Uuid().v4(),
                content: paymentMsg,
                status: MessageStatus.pending,
                senderId: widget.self.id,
                receiverId: widget.other.id,
                timestamp: Timestamp.now(),
              ),
            );
        // A matching sent invoice flips to Paid automatically.
        InvoiceService.autoMarkPaid(
          ownerUid: widget.self.id,
          clientUid: widget.other.id,
          amount: double.tryParse(amount.replaceAll(',', '')) ?? 0,
          messageId: clientMessageId,
        );
      },
    );
  }

  void onAttachmentsIconPressed(BuildContext context) {
    final focusNode = ref.read(chatControllerProvider).fieldFocusNode;
    focusNode.unfocus();
    Future.delayed(
      Duration(
        milliseconds: MediaQuery.of(context).viewInsets.bottom > 0 ? 300 : 0,
      ),
      () async {
        if (!context.mounted) return;
        showDialog(
          barrierColor: null,
          context: context,
          builder: (context) {
            return Dialog(
              alignment: Alignment.bottomCenter,
              insetPadding: EdgeInsets.symmetric(
                horizontal: 10.0,
                vertical: ref.read(chatControllerProvider).showEmojiPicker
                    ? 36.0
                    : 56.0,
              ),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(16.0),
              ),
              elevation: 0,
              child: Padding(
                padding: const EdgeInsets.only(top: 24.0),
                child: AttachmentPicker(
                  onPayment: () => _openPaymentSheet(context),
                ),
              ),
            );
          },
        );
      },
    );
  }
}

class ChatStream extends ConsumerStatefulWidget {
  const ChatStream({
    super.key,
  });

  @override
  ConsumerState<ChatStream> createState() => _ChatStreamState();
}

class _ChatStreamState extends ConsumerState<ChatStream> {
  late final User self;
  late final User other;
  late final String chatId;
  late final ScrollController scrollController;
  late Stream<List<Message>> messageStream;
  StreamSubscription<DocumentSnapshot>? _chatSettingsSub;

  bool isInitialRender = true;
  int unreadCount = 0;
  int prevMsgCount = 0;
  final bannerKey = GlobalKey();
  int _messageLimit = 100;
  bool _isLoadingMore = false;
  String? _highlightedMessageId;
  Timer? _highlightTimer;

  void _jumpToMessage(String targetMessageId, List<Message> messages) {
    final targetIndex = messages.indexWhere((m) => m.id == targetMessageId);
    if (targetIndex != -1 && scrollController.hasClients) {
      final estimatedOffset = (targetIndex * 78.0).clamp(
        scrollController.position.minScrollExtent,
        scrollController.position.maxScrollExtent,
      );
      scrollController.animateTo(
        estimatedOffset,
        duration: const Duration(milliseconds: 350),
        curve: Curves.easeOutCubic,
      );
      _highlightTimer?.cancel();
      setState(() {
        _highlightedMessageId = targetMessageId;
      });
      _highlightTimer = Timer(const Duration(milliseconds: 1800), () {
        if (mounted) {
          setState(() {
            _highlightedMessageId = null;
          });
        }
      });
    }
  }

  void _onScroll() {
    if (scrollController.hasClients &&
        scrollController.position.pixels >=
            scrollController.position.maxScrollExtent - 250 &&
        !_isLoadingMore) {
      _isLoadingMore = true;
      _messageLimit += 50;
      setState(() {
        IsarDb.purgeDisappearingMessages(
            forChatId: chatId, forContactId: other.id);
        messageStream = IsarDb.getChatStream(chatId, limit: _messageLimit);
      });
      Future.delayed(const Duration(milliseconds: 300), () {
        if (mounted) _isLoadingMore = false;
      });
    }
  }

  @override
  void initState() {
    self = ref.read(chatControllerProvider.notifier).self;
    other = ref.read(chatControllerProvider.notifier).other;
    chatId = getChatId(self.id, other.id);

    IsarDb.purgeDisappearingMessages(forChatId: chatId, forContactId: other.id);
    messageStream = IsarDb.getChatStream(chatId, limit: _messageLimit);
    scrollController = ScrollController();
    scrollController.addListener(_onScroll);

    _chatSettingsSub = FirebaseFirestore.instance
        .collection('chat_settings')
        .doc(chatId)
        .snapshots()
        .listen((snapshot) {
      if (snapshot.exists && snapshot.data() != null) {
        final val = snapshot.data()!['disappearingDuration'] as String?;
        if (val != null && val.isNotEmpty) {
          SharedPref.instance.setString('chat_disappearing_$chatId', val);
          SharedPref.instance
              .setString('contact_disappearing_${other.id}', val);
          IsarDb.purgeDisappearingMessages(
              forChatId: chatId, forContactId: other.id);
          if (mounted) setState(() {});
        }
      }
    }, onError: (e) {
      debugPrint('[ChatStream] chat_settings listener error: $e');
    });

    super.initState();
  }

  @override
  void dispose() {
    _highlightTimer?.cancel();
    _chatSettingsSub?.cancel();
    scrollController.removeListener(_onScroll);
    scrollController.dispose();
    super.dispose();
  }

  void handleNewMessage(Message message) {
    if (message.senderId == self.id) {
      unreadCount = 0;
      if (message.status == MessageStatus.pending) {
        scrollToBottom();
      }
    } else {
      unreadCount = unreadCount > 0 ? unreadCount + 1 : 0;
    }
  }

  void handleInitialData(int unreadMsgCount) {
    isInitialRender = false;
    unreadCount = unreadMsgCount;

    if (unreadCount > 0) {
      scrollToUnreadBanner();
    }
  }

  int updateUnreadCount(List<Message> messages) {
    int unreadCount = 0;

    for (final message in messages) {
      if (message.senderId == self.id) break;
      if (message.status == MessageStatus.seen) break;
      unreadCount++;
    }

    WidgetsBinding.instance.addPostFrameCallback((_) {
      ref.read(chatControllerProvider.notifier).setUnreadCount(unreadCount);
    });

    return unreadCount;
  }

  void scrollToUnreadBanner() {
    WidgetsBinding.instance.addPostFrameCallback((timeStamp) {
      Scrollable.ensureVisible(
        bannerKey.currentContext!,
        alignmentPolicy: ScrollPositionAlignmentPolicy.keepVisibleAtEnd,
      );
    });
  }

  void scrollToBottom() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      scrollController.animateTo(
        scrollController.position.minScrollExtent,
        duration: const Duration(milliseconds: 300),
        curve: Curves.easeOutCubic,
      );
    });
  }

  void markAsSeen(Message message) {
    if (message.senderId == self.id) return;
    if (message.status == MessageStatus.seen) return;
    final readReceiptsEnabled =
        SharedPref.instance.getBool('privacy_read_receipts') ?? true;
    if (!readReceiptsEnabled) {
      IsarDb.updateMessage(message.id, status: MessageStatus.seen);
      return;
    }
    ref.read(chatControllerProvider.notifier).markMessageAsSeen(message);
  }

  int getMessageIndexByKey(Key key, List<Message> messages) {
    final messageKey = key as ValueKey;
    return messages.indexWhere((msg) => msg.id == messageKey.value);
  }

  @override
  Widget build(BuildContext context) {
    final isDarkTheme = Theme.of(context).brightness == Brightness.dark;
    final colorTheme = Theme.of(context).custom.colorTheme;

    return StreamBuilder<List<Message>>(
      stream: messageStream,
      builder: (context, snapshot) {
        if (!snapshot.hasData) {
          return const ChatBubbleShimmerSkeleton();
        }

        final rawMessages = snapshot.data!;
        final disappearingTimer = SharedPref.instance
                .getString('chat_disappearing_$chatId') ??
            SharedPref.instance.getString('contact_disappearing_${other.id}') ??
            SharedPref.instance.getString('privacy_disappearing') ??
            'Off';
        Duration? expiryDuration;
        if (disappearingTimer == '24 hours') {
          expiryDuration = const Duration(hours: 24);
        } else if (disappearingTimer == '7 days') {
          expiryDuration = const Duration(days: 7);
        } else if (disappearingTimer == '90 days') {
          expiryDuration = const Duration(days: 90);
        }

        final now = DateTime.now();
        final cutoff =
            expiryDuration != null ? now.subtract(expiryDuration) : null;
        final List<Message> messages = rawMessages.where((m) {
          if (m.senderId != self.id && BlockService.isBlocked(m.senderId)) {
            return false;
          }
          if (m.expiresAt != null && m.expiresAt!.toDate().isBefore(now)) {
            return false;
          }
          if (cutoff != null && m.timestamp.toDate().isBefore(cutoff)) {
            return false;
          }
          return true;
        }).toList();
        final unreadMsgCount = updateUnreadCount(messages);

        if (isInitialRender) {
          handleInitialData(unreadMsgCount);
        } else if (messages.length - prevMsgCount > 0) {
          handleNewMessage(messages.first);
        }

        prevMsgCount = messages.length;

        if (messages.isEmpty) {
          return Stack(
            alignment: Alignment.topCenter,
            children: [
              Container(color: Colors.transparent),
              Center(
                child: SingleChildScrollView(
                  padding: const EdgeInsets.symmetric(horizontal: 24.0),
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      _buildSecurityBanner(context, isDarkTheme, colorTheme),
                      const SizedBox(height: 28),
                      Container(
                        width: 80,
                        height: 80,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          color: AppColors.primary.withValues(alpha: 0.12),
                        ),
                        child: const Center(
                          child: Text(
                            '👋',
                            style: TextStyle(fontSize: 40),
                          ),
                        ),
                      ),
                      const SizedBox(height: 16),
                      Text(
                        other.name.isNotEmpty
                            ? AppStrings.tr(
                                ref,
                                'sayHelloTo',
                                args: {'name': other.name},
                              )
                            : AppStrings.tr(ref, 'sayHello'),
                        style: TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.bold,
                          color: isDarkTheme
                              ? AppColors.darkTextPrimary
                              : AppColors.lightTextPrimary,
                        ),
                        textAlign: TextAlign.center,
                      ),
                      const SizedBox(height: 8),
                      Text(
                        AppStrings.tr(ref, 'noMessagesYet'),
                        style: TextStyle(
                          fontSize: 13.5,
                          color: isDarkTheme
                              ? AppColors.darkTextSecondary
                              : AppColors.lightTextSecondary,
                        ),
                        textAlign: TextAlign.center,
                      ),
                      const SizedBox(height: 20),
                      ElevatedButton.icon(
                        style: ElevatedButton.styleFrom(
                          backgroundColor: AppColors.primary,
                          foregroundColor: Colors.white,
                          shape: RoundedRectangleBorder(
                            borderRadius:
                                BorderRadius.circular(AppRadius.radiusXl),
                          ),
                          padding: const EdgeInsets.symmetric(
                            horizontal: 20,
                            vertical: 12,
                          ),
                        ),
                        onPressed: () {
                          HapticFeedback.lightImpact();
                          ref
                              .read(chatControllerProvider.notifier)
                              .sendMessageNoAttachments(
                                Message(
                                  id: const Uuid().v4(),
                                  content: AppStrings.tr(ref, 'helloWave'),
                                  status: MessageStatus.pending,
                                  senderId: self.id,
                                  receiverId: other.id,
                                  timestamp: Timestamp.now(),
                                ),
                              );
                        },
                        icon: const Text('👋', style: TextStyle(fontSize: 16)),
                        label: Text(
                          AppStrings.tr(ref, 'sayHello'),
                          style: const TextStyle(fontWeight: FontWeight.bold),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          );
        }

        return Stack(
          alignment: Alignment.topCenter,
          children: [
            Container(color: Colors.transparent),
            CustomScrollView(
              shrinkWrap: true,
              reverse: true,
              controller: scrollController,
              physics: const BouncingScrollPhysics(),
              slivers: [
                if (unreadCount > 0) ...[
                  SliverList.builder(
                    itemCount: unreadCount,
                    itemBuilder: (context, index) {
                      return buildMessageCard(index, messages);
                    },
                    findChildIndexCallback: (key) {
                      return getMessageIndexByKey(key, messages);
                    },
                  ),
                  SliverToBoxAdapter(
                    key: bannerKey,
                    child: UnreadMessagesBanner(
                      unreadCount: unreadCount,
                    ),
                  ),
                ],
                SliverList.builder(
                  itemCount: messages.length - unreadCount,
                  itemBuilder: (context, index) {
                    index = index + unreadCount;
                    return buildMessageCard(index, messages);
                  },
                  findChildIndexCallback: (key) {
                    return getMessageIndexByKey(key, messages);
                  },
                ),
                SliverToBoxAdapter(
                  child: _buildSecurityBanner(context, isDarkTheme, colorTheme),
                ),
                if (disappearingTimer != 'Off')
                  SliverToBoxAdapter(
                    child: Container(
                      margin: const EdgeInsets.symmetric(
                          horizontal: 32, vertical: 6),
                      padding: const EdgeInsets.symmetric(
                          horizontal: 12, vertical: 6),
                      decoration: BoxDecoration(
                        color: isDarkTheme
                            ? AppColors.darkSurfaceContainer
                            : AppColors.lightSurfaceContainer,
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          const Icon(Icons.timer_outlined,
                              size: 14, color: Color(0xFF8A96B2)),
                          const SizedBox(width: 6),
                          Flexible(
                            child: Text(
                              AppStrings.tr(
                                ref,
                                'disappearingMessagesOn',
                                args: {'timer': disappearingTimer},
                              ),
                              style: const TextStyle(
                                fontSize: 11.5,
                                color: Color(0xFF8A96B2),
                              ),
                              textAlign: TextAlign.center,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                SliverToBoxAdapter(
                  child: Center(
                    child: ChatDate(
                      date: dateFromTimestamp(messages.last.timestamp),
                    ),
                  ),
                ),
              ],
            ),
            Align(
              alignment: Alignment.bottomRight,
              child: ScrollButton(scrollController: scrollController),
            )
          ],
        );
      },
    );
  }

  Widget buildMessageCard(int index, List<Message> messages) {
    final message = messages[index];
    final isFirstMsg = index == messages.length - 1;
    final isSpecial =
        isFirstMsg || messages[index].senderId != messages[index + 1].senderId;
    // Newest bubble of a consecutive run by the same sender (bottom of group).
    final isLastInGroup =
        index == 0 || messages[index].senderId != messages[index - 1].senderId;
    final currMsgDate = dateFromTimestamp(messages[index].timestamp);
    final showDate = isFirstMsg ||
        currMsgDate != dateFromTimestamp(messages[index + 1].timestamp);

    return Column(
      key: ValueKey(message.id),
      children: [
        if (!isFirstMsg && showDate) ...[
          ChatDate(date: currMsgDate),
        ],
        VisibilityDetector(
          key: ValueKey('${message.id}_vd'),
          onVisibilityChanged: (info) {
            if (info.visibleFraction < 0.1) return;
            markAsSeen(message);
          },
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 300),
            curve: Curves.easeInOut,
            decoration: BoxDecoration(
              color: _highlightedMessageId == message.id
                  ? AppColors.primary.withValues(alpha: 0.25)
                  : Colors.transparent,
              borderRadius: BorderRadius.circular(12),
            ),
            child: SwipeToReply(
              enabled: !message.isDeleted,
              onReply: () {
                HapticFeedback.mediumImpact();
                ref
                    .read(chatControllerProvider.notifier)
                    .setReplyingMessage(message);
              },
              child: MessageCard(
                message: message,
                currentUserId: self.id,
                special: isSpecial,
                isLastInGroup: isLastInGroup,
                onTapReplyQuote: (targetId) =>
                    _jumpToMessage(targetId, messages),
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildSecurityBanner(
    BuildContext context,
    bool isDarkTheme,
    ColorTheme colorTheme,
  ) {
    return Center(
      child: InkWell(
        borderRadius: BorderRadius.circular(AppRadius.radiusMd),
        onTap: () {
          showAppDialog(
            context: context,
            icon: Icons.lock_outline_rounded,
            iconColor: AppColors.primary,
            title: AppStrings.tr(ref, 'secureMessagingTitle'),
            contentText: AppStrings.tr(ref, 'secureMessagingBody'),
            actions: [
              AppDialogAction(
                label: 'OK',
                isPrimary: true,
                onPressed: () => Navigator.pop(context),
              ),
            ],
          );
        },
        child: Container(
          width: MediaQuery.of(context).size.width * 0.88,
          margin: const EdgeInsets.only(bottom: 8, top: 4),
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(AppRadius.radiusMd),
            color: isDarkTheme
                ? Colors.white.withValues(alpha: 0.05)
                : Colors.white.withValues(alpha: 0.92),
            border: Border.all(
              color: isDarkTheme
                  ? Colors.white.withValues(alpha: 0.09)
                  : const Color(0xFFE2E7F4),
              width: 1,
            ),
          ),
          child: Row(
            children: [
              Icon(
                Icons.lock_rounded,
                size: 16,
                color: AppColors.accent,
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  AppStrings.tr(ref, 'secureMessagingShort'),
                  style: TextStyle(
                    fontSize: 12,
                    height: 1.3,
                    color: isDarkTheme
                        ? AppColors.darkTextSecondary
                        : AppColors.lightTextSecondary,
                    fontWeight: FontWeight.w500,
                  ),
                ),
              ),
              const SizedBox(width: 4),
              Icon(
                Icons.chevron_right_rounded,
                size: 18,
                color: isDarkTheme
                    ? AppColors.darkTextSecondary
                    : AppColors.lightTextSecondary,
              ),
            ],
          ),
        ),
      ),
    );
  }
}
