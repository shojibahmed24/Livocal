import 'dart:convert';
import 'dart:io';

import 'package:cached_network_image/cached_network_image.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import 'package:livocal/shared/models/user.dart';
import 'package:livocal/shared/services/image_upload_service.dart';
import 'package:livocal/shared/repositories/isar_db.dart';
import 'package:livocal/shared/utils/app_dialog.dart';
import 'package:livocal/shared/utils/text_safe.dart';
import 'package:livocal/shared/utils/app_localizations.dart';
import 'package:livocal/shared/utils/shared_pref.dart';
import 'package:livocal/shared/services/profile_privacy.dart';
import 'package:livocal/shared/utils/snackbars.dart';
import 'package:livocal/theme/app_colors.dart';
import 'package:livocal/theme/app_tokens.dart';

class ProfileEditScreen extends ConsumerStatefulWidget {
  final User user;
  const ProfileEditScreen({super.key, required this.user});

  @override
  ConsumerState<ProfileEditScreen> createState() => _ProfileEditScreenState();
}

class _ProfileEditScreenState extends ConsumerState<ProfileEditScreen> {
  late User _currentUser;
  late TextEditingController _nameController;
  late TextEditingController _aboutController;
  File? _newProfileImage;
  bool _isSaving = false;

  final List<String> _aboutPresets = [
    'Available',
    'Busy',
    'At school',
    'At the movies',
    'At work',
    'Battery about to die',
    'Can\'t talk, Livocal only',
    'In a meeting',
    'At the gym',
    'Sleeping',
    'Urgent calls only',
  ];

  @override
  void initState() {
    super.initState();
    _currentUser = widget.user;
    _nameController = TextEditingController(text: _currentUser.name);
    final savedAbout = SharedPref.instance.getString('user_about') ??
        'Hey there! I am using Livocal.';
    _aboutController = TextEditingController(text: savedAbout);
  }

  @override
  void dispose() {
    _nameController.dispose();
    _aboutController.dispose();
    super.dispose();
  }

  Future<void> _chooseImageSource() async {
    showModalBottomSheet(
      context: context,
      backgroundColor: Theme.of(context).brightness == Brightness.dark
          ? AppColors.darkSurface
          : AppColors.lightBackground,
      shape: const RoundedRectangleBorder(
        borderRadius:
            BorderRadius.vertical(top: Radius.circular(AppRadius.radiusLg)),
      ),
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 12),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              ListTile(
                leading: const Icon(Icons.camera_alt, color: AppColors.primary),
                title: Text(AppStrings.tr(ref, 'camera')),
                onTap: () async {
                  Navigator.pop(ctx);
                  final picked = await ImageUploadService.pick(camera: true);
                  if (picked == null || !mounted) return;
                  final file = File(picked.path);
                  setState(() => _newProfileImage = file);
                  await _uploadAndSaveProfilePhoto(file);
                },
              ),
              ListTile(
                leading:
                    const Icon(Icons.photo_library, color: AppColors.primary),
                title: Text(AppStrings.tr(ref, 'gallery')),
                onTap: () async {
                  Navigator.pop(ctx);
                  final picked = await ImageUploadService.pick();
                  if (picked == null || !mounted) return;
                  final file = File(picked.path);
                  setState(() => _newProfileImage = file);
                  await _uploadAndSaveProfilePhoto(file);
                },
              ),
              if (_currentUser.avatarUrl.isNotEmpty || _newProfileImage != null)
                ListTile(
                  leading:
                      const Icon(Icons.delete_outline, color: Colors.redAccent),
                  title: Text(
                    AppStrings.tr(ref, 'removePhoto'),
                    style: const TextStyle(color: Colors.redAccent),
                  ),
                  onTap: () async {
                    Navigator.pop(ctx);
                    setState(() {
                      _newProfileImage = null;
                      _currentUser = _currentUser.copyWith(avatarUrl: '');
                    });
                    await _syncUserToStorageAndFirestore(_currentUser);
                  },
                ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _uploadAndSaveProfilePhoto(File file) async {
    setState(() => _isSaving = true);
    try {
      final downloadUrl = await ImageUploadService.upload(
        XFile(file.path),
        folder: 'profiles',
      );

      _currentUser = _currentUser.copyWith(avatarUrl: downloadUrl);
      await _syncUserToStorageAndFirestore(_currentUser);

      if (mounted) {
        showSnackBar(
          context: context,
          content: 'Profile photo updated successfully',
          type: SnacBarType.info,
        );
      }
    } catch (e) {
      debugPrint('Failed to upload profile photo: $e');
      if (mounted) {
        showSnackBar(
          context: context,
          content: ImageUploadService.message(
            e,
            (key) => AppStrings.tr(ref, key),
          ),
          type: SnacBarType.error,
        );
      }
    } finally {
      if (mounted) setState(() => _isSaving = false);
    }
  }

  Future<void> _syncUserToStorageAndFirestore(User user) async {
    // 1. SharedPreferences
    await SharedPref.instance.setString('user', jsonEncode(user.toMap()));
    await SharedPref.instance
        .setString('user_about', _aboutController.text.trim());

    // 2. Local Isar
    await IsarDb.saveUser(user);

    // 3. Firestore
    try {
      await FirebaseFirestore.instance
          .collection('users')
          .doc(user.id)
          .set(ProfilePrivacy.publicMap(user), SetOptions(merge: true));
    } catch (e) {
      debugPrint('Failed to update user on Firestore: $e');
    }
  }

  void _showEditNameDialog() {
    final controller = TextEditingController(text: _currentUser.name);

    showAppDialog(
      context: context,
      title: AppStrings.tr(ref, 'enterYourName'),
      icon: Icons.person_outline,
      content: TextField(
        controller: controller,
        autofocus: true,
        maxLength: 30,
        decoration: InputDecoration(
          hintText: AppStrings.tr(ref, 'yourName'),
        ),
      ),
      actions: [
        AppDialogAction(
          label: AppStrings.tr(ref, 'cancel').toUpperCase(),
          onPressed: () => Navigator.pop(context),
        ),
        AppDialogAction(
          label: AppStrings.tr(ref, 'save').toUpperCase(),
          isPrimary: true,
          onPressed: () async {
            final newName = controller.text.trim();
            if (newName.isNotEmpty) {
              Navigator.pop(context);
              setState(() {
                _currentUser = _currentUser.copyWith(name: newName);
              });
              await _syncUserToStorageAndFirestore(_currentUser);
            }
          },
        ),
      ],
    );
  }

  void _showEditAboutDialog() {
    final controller = TextEditingController(text: _aboutController.text);

    showAppDialog(
      context: context,
      title: AppStrings.tr(ref, 'aboutDialogTitle'),
      icon: Icons.info_outline,
      content: SizedBox(
        width: double.maxFinite,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            TextField(
              controller: controller,
              autofocus: true,
              maxLength: 70,
              decoration: InputDecoration(
                hintText: AppStrings.tr(ref, 'aboutMessageHint'),
              ),
            ),
            Row(
              children: [
                const Icon(Icons.lock_outline_rounded,
                    size: 13, color: Colors.grey),
                const SizedBox(width: 5),
                Expanded(
                  child: Text(
                    AppStrings.tr(ref, 'aboutOnlyYouSee'),
                    style: const TextStyle(fontSize: 11.5, color: Colors.grey),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Text(
              AppStrings.tr(ref, 'selectAbout'),
              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
            ),
            const SizedBox(height: 8),
            Flexible(
              child: ListView.builder(
                shrinkWrap: true,
                itemCount: _aboutPresets.length,
                itemBuilder: (ctx, i) {
                  final preset = _aboutPresets[i];
                  return ListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    title: Text(preset, style: const TextStyle(fontSize: 14)),
                    onTap: () {
                      controller.text = preset;
                    },
                  );
                },
              ),
            ),
          ],
        ),
      ),
      actions: [
        AppDialogAction(
          label: AppStrings.tr(ref, 'cancel').toUpperCase(),
          onPressed: () => Navigator.pop(context),
        ),
        AppDialogAction(
          label: AppStrings.tr(ref, 'save').toUpperCase(),
          isPrimary: true,
          onPressed: () async {
            final newAbout = controller.text.trim();
            if (newAbout.isNotEmpty) {
              Navigator.pop(context);
              setState(() {
                _aboutController.text = newAbout;
              });
              await SharedPref.instance.setString('user_about', newAbout);
            }
          },
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) {
        if (!didPop) {
          Navigator.pop(context, _currentUser);
        }
      },
      child: Scaffold(
        appBar: AppBar(
          backgroundColor: isDark ? AppColors.darkSurface : AppColors.primary,
          foregroundColor: Colors.white,
          scrolledUnderElevation: 0,
          iconTheme: const IconThemeData(color: Colors.white),
          actionsIconTheme: const IconThemeData(color: Colors.white),
          title: const Text(
            'Profile',
            style: TextStyle(
              color: Colors.white,
              fontWeight: FontWeight.bold,
            ),
          ),
        ),
        body: ListView(
          padding: const EdgeInsets.symmetric(vertical: 24, horizontal: 16),
          children: [
            // Center Avatar with edit badge
            Center(
              child: Stack(
                alignment: Alignment.bottomRight,
                children: [
                  CircleAvatar(
                    radius: 70,
                    backgroundColor: Colors.grey[700],
                    backgroundImage: _newProfileImage != null
                        ? FileImage(_newProfileImage!)
                        : (_currentUser.avatarUrl.isNotEmpty
                            ? CachedNetworkImageProvider(_currentUser.avatarUrl)
                                as ImageProvider
                            : null),
                    child: (_newProfileImage == null &&
                            _currentUser.avatarUrl.isEmpty)
                        ? Text(
                            _currentUser.name.isNotEmpty
                                ? firstRune(_currentUser.name).toUpperCase()
                                : '?',
                            style: const TextStyle(
                              fontSize: 54,
                              fontWeight: FontWeight.bold,
                              color: Colors.white,
                            ),
                          )
                        : null,
                  ),
                  if (_isSaving)
                    const Positioned.fill(
                      child: CircularProgressIndicator(
                        color: AppColors.primary,
                      ),
                    ),
                  PositionedDirectional(
                    bottom: 4,
                    end: 4,
                    child: GestureDetector(
                      onTap: _chooseImageSource,
                      child: Container(
                        padding: const EdgeInsets.all(10),
                        decoration: const BoxDecoration(
                          color: AppColors.primary,
                          shape: BoxShape.circle,
                        ),
                        child: const Icon(
                          Icons.camera_alt,
                          color: Colors.white,
                          size: 22,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 36),

            // Name Tile
            ListTile(
              leading: const Icon(Icons.person_outline),
              title: Text(
                AppStrings.tr(ref, 'nameLabel'),
                style: const TextStyle(color: Colors.grey, fontSize: 13),
              ),
              subtitle: Text(
                _currentUser.name,
                style:
                    const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
              ),
              trailing: IconButton(
                icon: const Icon(Icons.edit, color: AppColors.primary),
                onPressed: _showEditNameDialog,
              ),
            ),
            Padding(
              padding: const EdgeInsetsDirectional.only(
                  start: 72, end: 16, bottom: 16),
              child: Text(
                AppStrings.tr(ref, 'nameVisibilityHint'),
                style: const TextStyle(fontSize: 12, color: Colors.grey),
              ),
            ),
            const Divider(height: 1),

            // About / Status Tile
            ListTile(
              leading: const Icon(Icons.info_outline),
              title: Text(
                AppStrings.tr(ref, 'aboutLabel'),
                style: const TextStyle(color: Colors.grey, fontSize: 13),
              ),
              subtitle: Text(
                _aboutController.text,
                style: const TextStyle(fontSize: 15),
              ),
              trailing: IconButton(
                icon: const Icon(Icons.edit, color: AppColors.primary),
                onPressed: _showEditAboutDialog,
              ),
            ),
            const Divider(height: 1),

            // Phone Number Tile
            ListTile(
              leading: const Icon(Icons.phone_outlined),
              title: Text(
                AppStrings.tr(ref, 'phoneLabel'),
                style: const TextStyle(color: Colors.grey, fontSize: 13),
              ),
              subtitle: Text(
                _currentUser.phone.getFormattedNumber(),
                style: const TextStyle(fontSize: 15),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
