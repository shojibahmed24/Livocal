import 'dart:async';
import 'dart:convert';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:local_auth/local_auth.dart';
import 'package:livocal/features/settings/services/block_service.dart';
import 'package:livocal/features/settings/views/blocked_contacts_screen.dart';
import 'package:livocal/shared/services/screen_security.dart';
import 'package:livocal/shared/repositories/isar_db.dart';
import 'package:livocal/shared/utils/app_dialog.dart';
import 'package:livocal/shared/utils/app_localizations.dart';
import 'package:livocal/shared/utils/shared_pref.dart';
import 'package:livocal/shared/utils/snackbars.dart';
import 'package:livocal/shared/widgets/app_auth_guard.dart';
import 'package:livocal/shared/widgets/settings_group.dart';
import 'package:livocal/shared/widgets/settings_row.dart';
import 'package:livocal/theme/app_colors.dart';

class PrivacySettingsScreen extends ConsumerStatefulWidget {
  const PrivacySettingsScreen({super.key});

  @override
  ConsumerState<PrivacySettingsScreen> createState() =>
      _PrivacySettingsScreenState();
}

class _PrivacySettingsScreenState extends ConsumerState<PrivacySettingsScreen> {
  String _lastSeen = 'Everyone';
  String _profilePhoto = 'Everyone';
  String _statusPrivacy = 'contacts';
  bool _readReceipts = true;
  String _disappearingTimer = 'Off';
  bool _fingerprintLock = false;
  bool _allowScreenshots = false;

  @override
  void initState() {
    super.initState();
    _lastSeen =
        SharedPref.instance.getString('privacy_last_seen') ?? 'Everyone';
    _profilePhoto =
        SharedPref.instance.getString('privacy_profile_photo') ?? 'Everyone';
    _statusPrivacy =
        SharedPref.instance.getString('status_privacy') ?? 'contacts';
    _readReceipts =
        SharedPref.instance.getBool('privacy_read_receipts') ?? true;

    // "My contacts" cannot be enforced per-viewer with the current data model,
    // so legacy values are migrated to the strict option instead of pretending.
    for (final key in ['privacy_last_seen', 'privacy_profile_photo']) {
      if (SharedPref.instance.getString(key) == 'My contacts') {
        SharedPref.instance.setString(key, 'Nobody');
      }
    }
    _lastSeen =
        SharedPref.instance.getString('privacy_last_seen') ?? 'Everyone';
    _profilePhoto =
        SharedPref.instance.getString('privacy_profile_photo') ?? 'Everyone';
    final cachedDisappearing =
        SharedPref.instance.getString('privacy_disappearing');
    if (cachedDisappearing != null) {
      _disappearingTimer = cachedDisappearing;
    } else {
      _disappearingTimer = 'Off';
      final uid = FirebaseAuth.instance.currentUser?.uid;
      if (uid != null && uid.isNotEmpty) {
        FirebaseFirestore.instance
            .collection('users')
            .doc(uid)
            .get()
            .then((doc) {
          if (doc.exists && mounted) {
            final cloudTimer =
                doc.data()?['defaultDisappearingTimer'] as String?;
            if (cloudTimer != null && cloudTimer.isNotEmpty) {
              setState(() => _disappearingTimer = cloudTimer);
              SharedPref.instance.setString('privacy_disappearing', cloudTimer);
            }
          }
        }).catchError((e) {
          debugPrint(
              '[PrivacySettings] Fetch cloud disappearing timer error: $e');
        });
      }
    }
    _fingerprintLock =
        SharedPref.instance.getBool('privacy_fingerprint') ?? false;
    _allowScreenshots =
        SharedPref.instance.getBool(ScreenSecurity.prefAllowScreenshots) ??
            false;
  }

  String _localizeOption(String opt) {
    switch (opt) {
      case 'Everyone':
        return AppStrings.tr(ref, 'everyone');
      case 'My contacts':
        return AppStrings.tr(ref, 'myContacts');
      case 'Nobody':
        return AppStrings.tr(ref, 'nobody');
      case 'My contacts except...':
        return AppStrings.tr(ref, 'myContactsExcept');
      case 'Only share with...':
        return AppStrings.tr(ref, 'onlyShareWith');
      case 'Off':
        return AppStrings.tr(ref, 'off');
      case '24 hours':
        return AppStrings.tr(ref, 'hours24');
      case '7 days':
        return AppStrings.tr(ref, 'days7');
      case '90 days':
        return AppStrings.tr(ref, 'days90');
      default:
        return opt;
    }
  }

  void _showRadioOptionDialog({
    required String title,
    required List<String> options,
    required String currentValue,
    required ValueChanged<String> onSelected,
  }) {
    showAppDialog(
      context: context,
      title: title,
      content: RadioGroup<String>(
        groupValue: currentValue,
        onChanged: (val) {
          if (val != null) {
            onSelected(val);
            Navigator.pop(context);
          }
        },
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: options
              .map(
                (opt) => RadioListTile<String>(
                  title: Text(_localizeOption(opt)),
                  value: opt,
                ),
              )
              .toList(),
        ),
      ),
      actions: [
        AppDialogAction(
          label: AppStrings.tr(ref, 'cancel').toUpperCase(),
          onPressed: () => Navigator.pop(context),
        ),
      ],
    );
  }

  Future<void> _pickStatusAudience(String mode) async {
    final key = mode == 'except'
        ? 'status_privacy_excluded'
        : 'status_privacy_only';
    final contacts = await IsarDb.getContacts();
    final byUid = <String, String>{};
    for (final contact in contacts) {
      final uid = contact.userId;
      if (uid != null && uid.isNotEmpty) {
        byUid.putIfAbsent(
          uid,
          () => contact.displayName.trim().isEmpty
              ? contact.phoneNumber
              : contact.displayName,
        );
      }
    }
    final entries = byUid.entries.toList()
      ..sort((a, b) => a.value.toLowerCase().compareTo(b.value.toLowerCase()));
    final selected = (SharedPref.instance.getStringList(key) ?? []).toSet();
    if (!mounted) return;
    await showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: Text(
            AppStrings.tr(
              ref,
              mode == 'except' ? 'myContactsExcept' : 'onlyShareWith',
            ),
          ),
          content: SizedBox(
            width: 340,
            height: 340,
            child: entries.isEmpty
                ? Center(
                    child: Text(
                      'No registered contacts',
                      textAlign: TextAlign.center,
                    ),
                  )
                : ListView.builder(
                    itemCount: entries.length,
                    itemBuilder: (_, index) {
                      final entry = entries[index];
                      return CheckboxListTile(
                        value: selected.contains(entry.key),
                        title: Text(entry.value),
                        onChanged: (checked) {
                          setDialogState(() {
                            if (checked == true) {
                              selected.add(entry.key);
                            } else {
                              selected.remove(entry.key);
                            }
                          });
                        },
                      );
                    },
                  ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: Text(AppStrings.tr(ref, 'cancel')),
            ),
            TextButton(
              onPressed: () async {
                await SharedPref.instance.setStringList(key, selected.toList());
                if (ctx.mounted) Navigator.pop(ctx);
              },
              child: Text(AppStrings.tr(ref, 'doneLabel')),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Scaffold(
      appBar: AppBar(
        backgroundColor: isDark ? AppColors.darkSurface : AppColors.primary,
        foregroundColor: Colors.white,
        scrolledUnderElevation: 0,
        iconTheme: const IconThemeData(color: Colors.white),
        actionsIconTheme: const IconThemeData(color: Colors.white),
        title: Text(
          AppStrings.tr(ref, 'privacy'),
          style: const TextStyle(
            color: Colors.white,
            fontWeight: FontWeight.bold,
          ),
        ),
      ),
      body: SettingsGroupedList(
        children: [
          SettingsSectionHeader(title: AppStrings.tr(ref, 'whoCanSeeMyInfo')),
          SettingsRow(
            icon: Icons.visibility_outlined,
            title: AppStrings.tr(ref, 'lastSeenAndOnline'),
            subtitle: _localizeOption(_lastSeen),
            onTap: () => _showRadioOptionDialog(
              title: AppStrings.tr(ref, 'lastSeenAndOnline'),
              options: ['Everyone', 'Nobody'],
              currentValue: _lastSeen,
              onSelected: (val) {
                setState(() => _lastSeen = val);
                SharedPref.instance.setString('privacy_last_seen', val);
                // Apply immediately: stop publishing presence when hidden.
                final uid = FirebaseAuth.instance.currentUser?.uid;
                if (uid != null && uid.isNotEmpty) {
                  FirebaseFirestore.instance
                      .collection('users')
                      .doc(uid)
                      .update({
                    'activityStatus': val == 'Nobody' ? 'Offline' : 'Online',
                  }).catchError((e) {
                    debugPrint('[PrivacySettings] presence update error: $e');
                  });
                }
              },
            ),
          ),
          const Divider(height: 1),
          SettingsRow(
            icon: Icons.account_circle_outlined,
            title: AppStrings.tr(ref, 'profilePhoto'),
            subtitle: _localizeOption(_profilePhoto),
            onTap: () => _showRadioOptionDialog(
              title: AppStrings.tr(ref, 'profilePhoto'),
              options: ['Everyone', 'Nobody'],
              currentValue: _profilePhoto,
              onSelected: (val) async {
                setState(() => _profilePhoto = val);
                await SharedPref.instance
                    .setString('privacy_profile_photo', val);
                // Apply immediately to the shared profile document.
                final uid = FirebaseAuth.instance.currentUser?.uid ?? '';
                final current = SharedPref.instance.getString('user') ?? '';
                if (uid.isEmpty) return;
                try {
                  final stored = jsonDecode(current) as Map<String, dynamic>;
                  final avatarUrl = (stored['avatarUrl'] ?? '').toString();
                  await FirebaseFirestore.instance
                      .collection('users')
                      .doc(uid)
                      .set({
                    'avatarUrl': val == 'Nobody' ? '' : avatarUrl,
                  }, SetOptions(merge: true));
                } catch (e) {
                  debugPrint(
                      '[PrivacySettings] avatar privacy update error: $e');
                }
              },
            ),
          ),
          const Divider(height: 1),
          SettingsRow(
            icon: Icons.donut_large_outlined,
            title: AppStrings.tr(ref, 'status'),
            subtitle: _statusPrivacy == 'contacts'
                ? AppStrings.tr(ref, 'myContacts')
                : (_statusPrivacy == 'except'
                    ? AppStrings.tr(ref, 'myContactsExcept')
                    : AppStrings.tr(ref, 'onlyShareWith')),
            onTap: () => _showRadioOptionDialog(
              title: AppStrings.tr(ref, 'statusPrivacy'),
              options: [
                'My contacts',
                'My contacts except...',
                'Only share with...'
              ],
              currentValue: _statusPrivacy == 'contacts'
                  ? 'My contacts'
                  : (_statusPrivacy == 'except'
                      ? 'My contacts except...'
                      : 'Only share with...'),
              onSelected: (val) {
                final code = val == 'My contacts'
                    ? 'contacts'
                    : (val == 'My contacts except...' ? 'except' : 'only');
                setState(() => _statusPrivacy = code);
                SharedPref.instance.setString('status_privacy', code);
                if (code != 'contacts') {
                  unawaited(_pickStatusAudience(code));
                }
              },
            ),
          ),
          const Divider(height: 1),
          SettingsRow(
            icon: Icons.done_all_outlined,
            title: AppStrings.tr(ref, 'readReceipts'),
            subtitle: AppStrings.tr(ref, 'readReceiptsSub'),
            showChevron: false,
            trailing: Switch(
              value: _readReceipts,
              activeTrackColor: AppColors.primary,
              activeThumbColor: Colors.white,
              onChanged: (val) {
                setState(() => _readReceipts = val);
                SharedPref.instance.setBool('privacy_read_receipts', val);
              },
            ),
          ),
          const Divider(height: 1),
          SettingsSectionHeader(
              title: AppStrings.tr(ref, 'disappearingMessages')),
          SettingsRow(
            icon: Icons.timer_outlined,
            title: AppStrings.tr(ref, 'defaultMessageTimer'),
            subtitle: _localizeOption(_disappearingTimer),
            onTap: () => _showRadioOptionDialog(
              title: AppStrings.tr(ref, 'defaultMessageTimer'),
              options: ['Off', '24 hours', '7 days', '90 days'],
              currentValue: _disappearingTimer,
              onSelected: (val) async {
                setState(() => _disappearingTimer = val);
                await SharedPref.instance
                    .setString('privacy_disappearing', val);
                final uid = FirebaseAuth.instance.currentUser?.uid;
                if (uid != null && uid.isNotEmpty) {
                  try {
                    await FirebaseFirestore.instance
                        .collection('users')
                        .doc(uid)
                        .set({
                      'defaultDisappearingTimer': val,
                      'privacyUpdatedAt': FieldValue.serverTimestamp(),
                    }, SetOptions(merge: true)).timeout(
                            const Duration(seconds: 4));
                  } catch (e) {
                    debugPrint(
                        '[PrivacySettings] Error syncing disappearing timer: $e');
                  }
                }
              },
            ),
          ),
          const Divider(height: 1),
          SettingsSectionHeader(
              title: AppStrings.tr(ref, 'securityAndAppLock')),
          SettingsRow(
            icon: Icons.block_flipped,
            title: AppStrings.tr(ref, 'blockedContacts'),
            subtitle: '${BlockService.getBlockedIds().length} contacts',
            onTap: () async {
              await Navigator.push(
                context,
                MaterialPageRoute(
                  builder: (context) => const BlockedContactsScreen(),
                ),
              );
              if (mounted) setState(() {});
            },
          ),
          const Divider(height: 1),
          SettingsRow(
            icon: Icons.fingerprint_rounded,
            title: AppStrings.tr(ref, 'fingerprintLock'),
            subtitle: AppStrings.tr(ref, 'fingerprintLockSub'),
            showChevron: false,
            trailing: Switch(
              value: _fingerprintLock,
              activeTrackColor: AppColors.primary,
              activeThumbColor: Colors.white,
              onChanged: (val) async {
                AppAuthGuard.isSystemAuthenticating = true;
                try {
                  final auth = LocalAuthentication();
                  final canCheck = await auth.canCheckBiometrics;
                  final isSupported = await auth.isDeviceSupported();
                  if (!canCheck && !isSupported) {
                    if (context.mounted) {
                      showSnackBar(
                        context: context,
                        content: AppStrings.tr(ref, 'biometricNotSupported'),
                        type: SnacBarType.error,
                      );
                    }
                    return;
                  }

                  final authenticated = await auth.authenticate(
                    localizedReason: val
                        ? AppStrings.tr(ref, 'confirmFingerprintEnable')
                        : AppStrings.tr(ref, 'confirmFingerprintDisable'),
                    biometricOnly: false,
                    persistAcrossBackgrounding: true,
                  );

                  if (authenticated) {
                    AppAuthGuard.markUnlocked();
                    await SharedPref.instance
                        .setBool('privacy_fingerprint', val);
                    if (mounted) {
                      setState(() => _fingerprintLock = val);
                    }
                    if (context.mounted) {
                      showSnackBar(
                        context: context,
                        content: val
                            ? AppStrings.tr(ref, 'fingerprintLockEnabled')
                            : AppStrings.tr(ref, 'fingerprintLockDisabled'),
                        type: SnacBarType.info,
                      );
                    }
                  } else {
                    if (context.mounted) {
                      showSnackBar(
                        context: context,
                        content: AppStrings.tr(ref, 'biometricCancelled'),
                        type: SnacBarType.error,
                      );
                    }
                  }
                } catch (e) {
                  debugPrint('PrivacySettingsScreen biometric auth error: $e');
                  if (context.mounted) {
                    showSnackBar(
                      context: context,
                      content: '${AppStrings.tr(ref, 'biometricError')}: $e',
                      type: SnacBarType.error,
                    );
                  }
                } finally {
                  AppAuthGuard.isSystemAuthenticating = false;
                }
              },
            ),
          ),
          const Divider(height: 1),
          SettingsRow(
            icon: Icons.screenshot_monitor_rounded,
            title: AppStrings.tr(ref, 'allowScreenshots'),
            subtitle: AppStrings.tr(ref, 'allowScreenshotsSub'),
            showChevron: false,
            trailing: Switch(
              value: _allowScreenshots,
              activeTrackColor: AppColors.primary,
              activeThumbColor: Colors.white,
              onChanged: (val) async {
                setState(() => _allowScreenshots = val);
                await SharedPref.instance.setBool(
                  ScreenSecurity.prefAllowScreenshots,
                  val,
                );
                if (val) {
                  // Turn the current window's protection off right away.
                  await ScreenSecurity.disable();
                }
              },
            ),
          ),
        ],
      ),
    );
  }
}
