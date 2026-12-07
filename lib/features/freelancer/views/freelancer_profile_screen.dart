import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'package:livocal/features/freelancer/models/freelancer_profile.dart';
import 'package:livocal/features/freelancer/services/freelancer_profile_service.dart';
import 'package:livocal/features/freelancer/views/guest_call_screen.dart';
import 'package:livocal/features/freelancer/widgets/profile_sections.dart';
import 'package:livocal/features/freelancer/widgets/profile_form_fields.dart';
import 'package:livocal/features/freelancer/widgets/profile_header.dart';
import 'package:livocal/features/freelancer/widgets/profile_link_actions.dart';
import 'package:livocal/features/freelancer/widgets/profile_qr_dialog.dart';
import 'package:livocal/features/freelancer/widgets/profile_pro_fields.dart';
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

class _FreelancerProfileScreenState extends State<FreelancerProfileScreen> {
  final TextEditingController _displayNameCtrl = TextEditingController();
  final TextEditingController _headlineCtrl = TextEditingController();
  final TextEditingController _bioCtrl = TextEditingController();
  final TextEditingController _rateCtrl = TextEditingController();

  FreelancerProfile? _profile;
  Timer? _saveTimer;

  /// Kept outside setState: the form must not rebuild on autosave, otherwise
  /// the focused field would be recreated and the keyboard would close.
  final ValueNotifier<bool> _saved = ValueNotifier<bool>(false);

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    final pendingSave = _saveTimer?.isActive ?? false;
    _saveTimer?.cancel();
    if (pendingSave) unawaited(_persist());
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
    final remote = await FreelancerProfileService.fetchRemote(widget.user.id);
    final profile = remote ??
        await FreelancerProfileService.ensure(
          widget.user.id,
          displayName: widget.user.name,
          avatarUrl: widget.user.avatarUrl,
        );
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
      await FreelancerProfileService.save(profile);
    } catch (e) {
      debugPrint('[FreelancerProfile] save failed: $e');
      return;
    }
    if (!mounted) return;
    _saved.value = true;
    await Future<void>.delayed(const Duration(milliseconds: 1400));
    if (mounted) _saved.value = false;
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

  Future<void> _preview() => ProfileLinkActions.open(_profile!.publicUrl);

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
      body: profile == null
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 32),
              keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
              children: [
                Text(
                  _t('freelancerProfileSub'),
                  style: TextStyle(fontSize: 12.5, color: muted),
                ),
                const SizedBox(height: 12),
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
                const SizedBox(height: 18),
                ProfileFormFields(
                  profile: profile,
                  displayNameCtrl: _displayNameCtrl,
                  headlineCtrl: _headlineCtrl,
                  bioCtrl: _bioCtrl,
                  rateCtrl: _rateCtrl,
                  t: _t,
                  mutate: _mutate,
                ),
                const SizedBox(height: 16),
                // No ValueKey here: autosave changes updatedAt on every save,
                // and a changing key would recreate the fields (keyboard closes).
                ProfileProFields(
                  profile: profile,
                  t: _t,
                  mutate: _mutate,
                ),
                const SizedBox(height: 10),
                ProfileSections(
                  profile: profile,
                  t: _t,
                  textColor: textColor,
                  muted: muted,
                  mutate: _mutate,
                ),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  value: profile.published,
                  onChanged: _togglePublish,
                  activeThumbColor: AppColors.primary,
                  title: Text(
                    _t('publishPage'),
                    style: TextStyle(
                      fontSize: 13.5,
                      fontWeight: FontWeight.w600,
                      color: textColor,
                    ),
                  ),
                  subtitle: Text(
                    _t('publishSub'),
                    style: TextStyle(fontSize: 11.5, color: muted),
                  ),
                ),
              ],
            ),
    );
  }
}
