import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'package:livocal/features/freelancer/models/freelancer_profile.dart';
import 'package:livocal/features/freelancer/services/freelancer_profile_service.dart';
import 'package:livocal/features/freelancer/services/profile_completion.dart';
import 'package:livocal/features/freelancer/views/guest_call_screen.dart';
import 'package:livocal/features/freelancer/widgets/profile_completion_card.dart';
import 'package:livocal/features/freelancer/widgets/profile_sections.dart';
import 'package:livocal/features/freelancer/widgets/profile_form_fields.dart';
import 'package:livocal/features/freelancer/widgets/profile_header.dart';
import 'package:livocal/features/freelancer/widgets/profile_hero.dart';
import 'package:livocal/features/freelancer/widgets/profile_link_actions.dart';
import 'package:livocal/features/freelancer/widgets/profile_preview_sheet.dart';
import 'package:livocal/features/freelancer/widgets/profile_qr_dialog.dart';
import 'package:livocal/features/freelancer/widgets/profile_pro_fields.dart';
import 'package:livocal/features/freelancer/widgets/profile_section_card.dart';
import 'package:livocal/features/freelancer/widgets/regenerate_confirm.dart';
import 'package:livocal/shared/models/user.dart';
import 'package:livocal/shared/utils/app_localizations.dart';
import 'package:livocal/theme/app_colors.dart';

/// Freelancer public profile editor (F2).
class FreelancerProfileScreen extends StatefulWidget {
  final User user;

  const FreelancerProfileScreen({super.key, required this.user});

  @override
  State<FreelancerProfileScreen> createState() =>
      _FreelancerProfileScreenState();
}

class _FreelancerProfileScreenState extends State<FreelancerProfileScreen>
    with SingleTickerProviderStateMixin {
  final TextEditingController _displayNameCtrl = TextEditingController();
  final TextEditingController _headlineCtrl = TextEditingController();
  final TextEditingController _bioCtrl = TextEditingController();
  final TextEditingController _rateCtrl = TextEditingController();

  FreelancerProfile? _profile;
  Timer? _saveTimer;
  final GlobalKey _mediaKey = GlobalKey();
  late final TabController _tabController;
  late final List<ScrollController> _tabScrolls =
      List.generate(4, (_) => ScrollController());

  /// Kept outside setState: the form must not rebuild on autosave, otherwise
  /// the focused field would be recreated and the keyboard would close.
  final ValueNotifier<bool> _saved = ValueNotifier<bool>(false);
  bool _loadFailed = false;
  bool _remoteReadOk = true;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 4, vsync: this);
    _load();
  }

  @override
  void dispose() {
    final pendingSave = _saveTimer?.isActive ?? false;
    _saveTimer?.cancel();
    if (pendingSave) unawaited(_persist());
    _tabController.dispose();
    for (final controller in _tabScrolls) {
      controller.dispose();
    }
    _saved.dispose();
    _displayNameCtrl.dispose();
    _headlineCtrl.dispose();
    _bioCtrl.dispose();
    _rateCtrl.dispose();
    super.dispose();
  }

  String _t(String key) =>
      AppStrings.get(key, Localizations.localeOf(context).languageCode);

  Future<void> _load() async {
    if (mounted) setState(() => _loadFailed = false);
    final local = await FreelancerProfileService.read(widget.user.id);

    FreelancerProfile? remote;
    var remoteReadOk = true;
    try {
      remote = await FreelancerProfileService.fetchRemote(
        widget.user.id,
        persist: false,
        throwOnError: true,
      );
    } catch (_) {
      remoteReadOk = false;
    }

    // Never replace a cached draft with an empty editor when the cloud read
    // failed. Showing a retry state is safer than autosaving empty arrays over
    // a profile that already has content.
    if (remote == null && local == null && !remoteReadOk) {
      if (mounted) setState(() => _loadFailed = true);
      return;
    }

    final profile = _mergeProfiles(local, remote) ??
        await FreelancerProfileService.ensure(
          widget.user.id,
          displayName: widget.user.name,
          avatarUrl: widget.user.avatarUrl,
        );
    await FreelancerProfileService.cache(profile);
    _remoteReadOk = remoteReadOk;
    final remoteHadContent = remote?.hasPublicContent ?? false;

    if (!mounted) return;
    setState(() {
      _profile = profile;
      _displayNameCtrl.text = profile.displayName;
      _headlineCtrl.text = profile.headline;
      _bioCtrl.text = profile.bio;
      if (profile.rateAmount > 0) {
        _rateCtrl.text = profile.rateAmount % 1 == 0
            ? profile.rateAmount.toInt().toString()
            : profile.rateAmount.toString();
      }
    });

    // A local draft with real content wins over blank cloud placeholders.
    // Push it once so the public page is restored as well.
    if (remoteReadOk &&
        profile.hasPublicContent &&
        (remote == null ||
            !remoteHadContent ||
            (local != null && !local.synced))) {
      unawaited(FreelancerProfileService.save(profile));
    }
  }

  FreelancerProfile? _mergeProfiles(
    FreelancerProfile? local,
    FreelancerProfile? remote,
  ) {
    if (local == null) return remote;
    if (remote == null) return local;
    if (!local.synced && local.updatedAt.isAfter(remote.updatedAt)) {
      local.mergeMissingFrom(remote);
      return local;
    }
    remote.mergeMissingFrom(local);
    return remote;
  }

  void _mutate(void Function(FreelancerProfile profile) change) {
    final profile = _profile;
    if (profile == null) return;
    HapticFeedback.selectionClick();
    setState(() => change(profile));
    _saveTimer?.cancel();
    _saveTimer = Timer(const Duration(milliseconds: 450), _persist);
  }

  Future<void> _persist() async {
    final profile = _profile;
    if (profile == null) return;
    try {
      await FreelancerProfileService.save(profile, push: _remoteReadOk);
    } catch (e) {
      debugPrint('[FreelancerProfile] save failed: $e');
      return;
    }
    if (!mounted) return;
    _saved.value = true;
    await Future<void>.delayed(const Duration(milliseconds: 1400));
    if (mounted) _saved.value = false;
  }

  Future<void> _onPrimaryAction() async {
    final profile = _profile;
    if (profile == null) return;
    if (!profile.published) {
      await _togglePublish(true);
      return;
    }
    await _persist();
  }

  void _openMedia() {
    _tabController.animateTo(3);
  }

  void _showCompletionSheet(ProfileCompletion completion) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: isDark ? AppColors.darkSurface : Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) => SafeArea(
        child: SingleChildScrollView(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(18, 14, 18, 18),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  _t('profileStrength'),
                  style: const TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 10),
                ...completion.items.map(
                  (item) => ListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    onTap: item.done
                        ? null
                        : () {
                            Navigator.pop(ctx);
                            _jumpToCompletionItem(item.id);
                          },
                    leading: Icon(
                      item.done
                          ? Icons.check_circle_rounded
                          : Icons.radio_button_unchecked_rounded,
                      size: 20,
                      color: item.done
                          ? AppColors.primary
                          : (isDark ? Colors.white38 : Colors.black38),
                    ),
                    title: Text(
                      _t(item.labelKey),
                      style: TextStyle(
                        fontSize: 12.5,
                        fontWeight:
                            item.done ? FontWeight.w500 : FontWeight.w700,
                      ),
                    ),
                    trailing: item.done
                        ? null
                        : Text(
                            _t('fixNow'),
                            style: const TextStyle(
                              fontSize: 11.5,
                              fontWeight: FontWeight.w700,
                              color: AppColors.primary,
                            ),
                          ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  void _jumpToCompletionItem(String id) {
    if (id == 'published') {
      _togglePublish(true);
      return;
    }
    final tab = switch (id) {
      'avatar' || 'cover' => 3,
      'services' => 2,
      'portfolio' || 'experience' => 1,
      _ => 0,
    };
    _tabController.animateTo(tab);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final controller = _tabScrolls[tab];
      if (controller.hasClients) {
        controller.animateTo(
          0,
          duration: const Duration(milliseconds: 300),
          curve: Curves.easeOut,
        );
      }
    });
  }

  void _onUsernameUpdated() {
    setState(() {});
    final profile = _profile;
    if (profile == null || profile.published) return;
    final lang = Localizations.localeOf(context).languageCode;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          AppStrings.get(
            'usernameSavedPublishHint',
            lang,
            args: {'name': profile.handle},
          ),
        ),
      ),
    );
  }

  Future<void> _copyLink() =>
      ProfileLinkActions.copy(context, _profile!.publicUrl, _t);

  Future<void> _shareLink() =>
      ProfileLinkActions.share(_profile!.publicUrl, _profile!.displayName);

  Future<void> _preview() {
    final profile = _profile;
    if (profile == null) return Future<void>.value();
    return showProfilePreviewSheet(context, profile: profile, t: _t);
  }

  Future<void> _openGuestCall() async {
    final profile = _profile;
    if (profile == null) return;
    await Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => GuestCallScreen(
          handle: profile.handle,
          displayName: profile.displayName,
          t: _t,
        ),
      ),
    );
  }

  Future<void> _togglePublish(bool value) async {
    if (!_remoteReadOk) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(_t('checkConnectionRetry'))),
      );
      return;
    }
    if (value) {
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: Text(_t('publishPage')),
          content: Text(_t('publishConfirm')),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(false),
              child: Text(_t('cancel')),
            ),
            FilledButton(
              onPressed: () => Navigator.of(ctx).pop(true),
              child: Text(_t('publishPage')),
            ),
          ],
        ),
      );
      if (confirmed != true) return;
    }
    final profile = _profile;
    if (profile == null) return;
    setState(() => profile.published = value);
    try {
      await FreelancerProfileService.setPublished(profile, value);
    } catch (e) {
      debugPrint('[FreelancerProfile] publish failed: $e');
      if (!mounted) return;
      setState(() => profile.published = !value);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(_t('summaryFailed'))),
      );
    }
  }

  Future<void> _regenerateSlug() async {
    final profile = _profile;
    if (profile == null) return;
    if (!await confirmRegenerateLink(context, _t)) return;
    _saveTimer?.cancel();
    await FreelancerProfileService.regenerateSlug(profile);
    if (mounted) setState(() {});
  }

  Widget _tabList(
    BuildContext innerContext,
    int index,
    List<Widget> children,
  ) {
    return CustomScrollView(
      controller: _tabScrolls[index],
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      slivers: [
        SliverOverlapInjector(
          handle: NestedScrollView.sliverOverlapAbsorberHandleFor(
            innerContext,
          ),
        ),
        SliverPadding(
          padding: const EdgeInsets.fromLTRB(16, 14, 16, 120),
          sliver: SliverList(
            delegate: SliverChildListDelegate(children),
          ),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final textColor =
        isDark ? AppColors.darkTextPrimary : AppColors.lightTextPrimary;
    final muted =
        isDark ? AppColors.darkTextSecondary : AppColors.lightTextSecondary;
    final profile = _profile;
    return Scaffold(
      appBar: AppBar(
        title: Text(_t('freelancerProfile')),
        actions: [
          ValueListenableBuilder<bool>(
            valueListenable: _saved,
            builder: (context, saved, _) {
              if (!saved) return const SizedBox.shrink();
              return Padding(
                padding: const EdgeInsetsDirectional.only(end: 14),
                child: Row(
                  children: [
                    const Icon(
                      Icons.check_circle_rounded,
                      size: 15,
                      color: AppColors.primary,
                    ),
                    const SizedBox(width: 4),
                    Text(
                      _t('saved'),
                      style: const TextStyle(
                        fontSize: 11.5,
                        color: AppColors.primary,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ],
                ),
              );
            },
          ),
        ],
      ),
      body: _loadFailed && profile == null
          ? Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      _t('checkConnectionRetry'),
                      textAlign: TextAlign.center,
                      style: TextStyle(fontSize: 13.5, color: muted),
                    ),
                    const SizedBox(height: 12),
                    FilledButton(
                      onPressed: _load,
                      child: Text(_t('retry')),
                    ),
                  ],
                ),
              ),
            )
          : profile == null
              ? const Center(child: CircularProgressIndicator())
              : NestedScrollView(
                  headerSliverBuilder: (context, innerBoxIsScrolled) => [
                    SliverToBoxAdapter(
                      child: Padding(
                        padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
                        child: Column(
                          children: [
                            ProfileHero(
                              profile: profile,
                              t: _t,
                              onPreview: _preview,
                              onShare: _shareLink,
                              onQr: () => showProfileQrDialog(
                                context,
                                url: profile.publicUrl,
                                name: profile.displayName,
                                t: _t,
                              ),
                              onGuestCall: _openGuestCall,
                              onEditMedia: _openMedia,
                            ),
                            const SizedBox(height: 12),
                            ProfileCompletionCard(
                              completion: ProfileCompletion.compute(profile),
                              t: _t,
                              onFix: () => _showCompletionSheet(
                                ProfileCompletion.compute(profile),
                              ),
                            ),
                            const SizedBox(height: 14),
                            ProfileHeader(
                              profile: profile,
                              t: _t,
                              textColor: textColor,
                              muted: muted,
                              onUpdated: _onUsernameUpdated,
                              onCopy: _copyLink,
                              onShare: _shareLink,
                              onPreview: _preview,
                              onRegenerate: _regenerateSlug,
                              onPublish: () => _togglePublish(true),
                              onQr: () => showProfileQrDialog(
                                context,
                                url: profile.publicUrl,
                                name: profile.displayName,
                                t: _t,
                              ),
                              onGuestCall: _openGuestCall,
                            ),
                          ],
                        ),
                      ),
                    ),
                    SliverOverlapAbsorber(
                      handle: NestedScrollView.sliverOverlapAbsorberHandleFor(
                        context,
                      ),
                      sliver: SliverPersistentHeader(
                        pinned: true,
                        delegate: _ProfileTabBarDelegate(
                          background: Theme.of(context).scaffoldBackgroundColor,
                          tabBar: TabBar(
                            controller: _tabController,
                            labelColor: AppColors.primary,
                            unselectedLabelColor: muted,
                            indicatorColor: AppColors.primary,
                            indicatorSize: TabBarIndicatorSize.label,
                            dividerColor: Colors.transparent,
                            labelStyle: const TextStyle(
                              fontSize: 12.5,
                              fontWeight: FontWeight.w700,
                            ),
                            unselectedLabelStyle:
                                const TextStyle(fontSize: 12.5),
                            tabs: [
                              Tab(text: _t('tabAbout')),
                              Tab(text: _t('tabWork')),
                              Tab(text: _t('tabServices')),
                              Tab(text: _t('tabStyle')),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ],
                  body: Builder(
                    builder: (innerContext) => TabBarView(
                      controller: _tabController,
                      children: [
                        _tabList(innerContext, 0, [
                          ProfileSectionCard(
                            icon: Icons.person_outline_rounded,
                            title: _t('tabAbout'),
                            child: ProfileFormFields(
                              profile: profile,
                              displayNameCtrl: _displayNameCtrl,
                              headlineCtrl: _headlineCtrl,
                              bioCtrl: _bioCtrl,
                              rateCtrl: _rateCtrl,
                              t: _t,
                              mutate: _mutate,
                            ),
                          ),
                        ]),
                        _tabList(innerContext, 1, [
                          ProfileSections(
                            profile: profile,
                            t: _t,
                            textColor: textColor,
                            muted: muted,
                            mutate: _mutate,
                            visible: const {
                              'experience',
                              'education',
                              'certifications',
                              'cases',
                              'portfolio',
                            },
                          ),
                        ]),
                        _tabList(innerContext, 2, [
                          ProfileSections(
                            profile: profile,
                            t: _t,
                            textColor: textColor,
                            muted: muted,
                            mutate: _mutate,
                            visible: const {'services', 'faq'},
                          ),
                        ]),
                        _tabList(innerContext, 3, [
                          ProfileSectionCard(
                            icon: Icons.photo_library_outlined,
                            title: _t('mediaLabel'),
                            child: KeyedSubtree(
                              key: _mediaKey,
                              child: ProfileProFields(
                                profile: profile,
                                t: _t,
                                mutate: _mutate,
                              ),
                            ),
                          ),
                          const SizedBox(height: 16),
                          ProfileSections(
                            profile: profile,
                            t: _t,
                            textColor: textColor,
                            muted: muted,
                            mutate: _mutate,
                            visible: const {'accent', 'order'},
                          ),
                        ]),
                      ],
                    ),
                  ),
                ),
      bottomNavigationBar: profile == null
          ? null
          : SafeArea(
              top: false,
              child: Container(
                padding: const EdgeInsets.fromLTRB(16, 10, 16, 10),
                decoration: BoxDecoration(
                  color: isDark ? AppColors.darkSurface : Colors.white,
                  border: Border(
                    top: BorderSide(
                      color: isDark
                          ? Colors.white.withValues(alpha: 0.08)
                          : const Color(0xFFE2E8F0),
                    ),
                  ),
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed: _preview,
                        icon: const Icon(Icons.open_in_new_rounded, size: 17),
                        label: Text(
                          _t('previewPublicPage'),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontSize: 12),
                        ),
                        style: OutlinedButton.styleFrom(
                          minimumSize: const Size(0, 46),
                          foregroundColor: textColor,
                          side: BorderSide(
                            color: isDark
                                ? Colors.white24
                                : const Color(0xFFCBD5E1),
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: FilledButton.icon(
                        onPressed: _onPrimaryAction,
                        icon: Icon(
                          profile.published
                              ? Icons.check_rounded
                              : Icons.public_rounded,
                          size: 17,
                        ),
                        label: Text(
                          profile.published
                              ? _t('updateProfile')
                              : _t('publishNow'),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontSize: 12),
                        ),
                        style: FilledButton.styleFrom(
                          minimumSize: const Size(0, 46),
                          backgroundColor: AppColors.primary,
                          foregroundColor: Colors.white,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
    );
  }
}

class _ProfileTabBarDelegate extends SliverPersistentHeaderDelegate {
  final TabBar tabBar;
  final Color background;

  const _ProfileTabBarDelegate({
    required this.tabBar,
    required this.background,
  });

  @override
  double get minExtent => 52;

  @override
  double get maxExtent => 52;

  @override
  Widget build(
    BuildContext context,
    double shrinkOffset,
    bool overlapsContent,
  ) {
    return Container(
      color: background,
      alignment: Alignment.center,
      child: tabBar,
    );
  }

  @override
  bool shouldRebuild(covariant _ProfileTabBarDelegate oldDelegate) {
    return oldDelegate.tabBar != tabBar || oldDelegate.background != background;
  }
}
