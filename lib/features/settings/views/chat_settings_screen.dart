import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import 'package:livocal/shared/repositories/isar_db.dart';
import 'package:livocal/shared/utils/app_dialog.dart';
import 'package:livocal/shared/utils/app_localizations.dart';
import 'package:livocal/shared/utils/shared_pref.dart';
import 'package:livocal/shared/utils/storage_paths.dart';
import 'package:livocal/shared/utils/snackbars.dart';
import 'package:livocal/shared/widgets/settings_group.dart';
import 'package:livocal/shared/widgets/settings_row.dart';
import 'package:livocal/theme/app_colors.dart';
import 'package:livocal/theme/theme.dart';

class ChatSettingsScreen extends ConsumerStatefulWidget {
  const ChatSettingsScreen({super.key});

  @override
  ConsumerState<ChatSettingsScreen> createState() => _ChatSettingsScreenState();
}

class _ChatSettingsScreenState extends ConsumerState<ChatSettingsScreen> {
  bool _enterIsSend = false;
  bool _mediaVisibility = true;
  String _fontSize = 'Medium';
  String _wallpaper = 'Default';

  @override
  void initState() {
    super.initState();
    _enterIsSend = SharedPref.instance.getBool('chat_enter_is_send') ?? false;
    _mediaVisibility =
        SharedPref.instance.getBool('chat_media_visibility') ?? true;
    _fontSize = SharedPref.instance.getString('chat_font_size') ?? 'Medium';
    _wallpaper = SharedPref.instance.getString('chat_wallpaper') ?? 'Default';
  }

  void _showThemeDialog() {
    final currentTheme = ref.read(themeModeProvider);

    showAppDialog(
      context: context,
      title: AppStrings.tr(ref, 'chooseTheme'),
      icon: Icons.brightness_6_rounded,
      content: RadioGroup<ThemeMode>(
        groupValue: currentTheme,
        onChanged: (mode) {
          if (mode != null) {
            ref.read(themeModeProvider.notifier).setThemeMode(mode);
            Navigator.pop(context);
            setState(() {});
          }
        },
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            RadioListTile<ThemeMode>(
              title: Text(AppStrings.tr(ref, 'systemDefault')),
              value: ThemeMode.system,
            ),
            RadioListTile<ThemeMode>(
              title: Text(AppStrings.tr(ref, 'light')),
              value: ThemeMode.light,
            ),
            RadioListTile<ThemeMode>(
              title: Text(AppStrings.tr(ref, 'dark')),
              value: ThemeMode.dark,
            ),
          ],
        ),
      ),
      actions: [
        AppDialogAction(
          label: AppStrings.tr(ref, 'cancel'),
          onPressed: () => Navigator.pop(context),
        ),
      ],
    );
  }

  void _showWallpaperPicker() {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final solidColors = [
      0xFF0A0F1E,
      0xFF101D25,
      0xFF0A2E23,
      0xFF2A1F0D,
      0xFF20132E,
      0xFF2D1016,
      0xFF121212,
      0xFF262D31,
    ];

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: isDark ? const Color(0xFF16203A) : Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) {
        return SafeArea(
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 16),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Center(
                  child: Container(
                    width: 40,
                    height: 4,
                    decoration: BoxDecoration(
                      color: Colors.grey.withValues(alpha: 0.4),
                      borderRadius: BorderRadius.circular(2),
                    ),
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(20, 16, 20, 12),
                  child: Text(
                    AppStrings.tr(ref, 'chatWallpaper'),
                    style: const TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                ),
                ListTile(
                  leading: const Icon(Icons.wallpaper_rounded,
                      color: AppColors.primary),
                  title: Text(AppStrings.tr(ref, 'defaultDoodleWallpaper')),
                  onTap: () async {
                    await SharedPref.instance
                        .setString('chat_wallpaper', 'Default');
                    if (mounted) setState(() => _wallpaper = 'Default');
                    if (ctx.mounted) Navigator.pop(ctx);
                    if (mounted) {
                      showSnackBar(
                        context: context,
                        content: AppStrings.tr(ref, 'wallpaperResetDefault'),
                        type: SnacBarType.info,
                      );
                    }
                  },
                ),
                ListTile(
                  leading: const Icon(Icons.photo_library_outlined,
                      color: AppColors.primary),
                  title: Text(AppStrings.tr(ref, 'chooseFromGallery')),
                  onTap: () async {
                    Navigator.pop(ctx);
                    final picker = ImagePicker();
                    final image =
                        await picker.pickImage(source: ImageSource.gallery);
                    if (image != null) {
                      await SharedPref.instance
                          .setString('chat_wallpaper', image.path);
                      if (mounted) setState(() => _wallpaper = 'Custom Photo');
                      if (mounted) {
                        showSnackBar(
                          context: context,
                          content: AppStrings.tr(ref, 'customWallpaperSet'),
                          type: SnacBarType.info,
                        );
                      }
                    }
                  },
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(20, 16, 20, 8),
                  child: Text(
                    AppStrings.tr(ref, 'solidColor').toUpperCase(),
                    style: const TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w600,
                        color: Colors.grey),
                  ),
                ),
                SizedBox(
                  height: 60,
                  child: ListView.separated(
                    padding: const EdgeInsets.symmetric(horizontal: 20),
                    scrollDirection: Axis.horizontal,
                    itemCount: solidColors.length,
                    separatorBuilder: (_, __) => const SizedBox(width: 12),
                    itemBuilder: (_, index) {
                      final colorVal = solidColors[index];
                      return GestureDetector(
                        onTap: () async {
                          final key = 'color_$colorVal';
                          await SharedPref.instance
                              .setString('chat_wallpaper', key);
                          if (mounted) setState(() => _wallpaper = key);
                          if (ctx.mounted) Navigator.pop(ctx);
                          if (mounted) {
                            showSnackBar(
                              context: context,
                              content: AppStrings.tr(ref, 'wallpaperUpdated'),
                              type: SnacBarType.info,
                            );
                          }
                        },
                        child: Container(
                          width: 48,
                          height: 48,
                          decoration: BoxDecoration(
                            color: Color(colorVal),
                            shape: BoxShape.circle,
                            border: Border.all(
                              color: Colors.white24,
                              width: 2,
                            ),
                          ),
                        ),
                      );
                    },
                  ),
                ),
                const SizedBox(height: 12),
              ],
            ),
          ),
        );
      },
    );
  }

  void _showFontSizeDialog() {
    const options = ['Small', 'Medium', 'Large'];

    showAppDialog(
      context: context,
      title: AppStrings.tr(ref, 'fontSize'),
      icon: Icons.format_size_rounded,
      content: RadioGroup<String>(
        groupValue: _fontSize,
        onChanged: (val) {
          if (val != null) {
            setState(() => _fontSize = val);
            SharedPref.instance.setString('chat_font_size', val);
            Navigator.pop(context);
          }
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
                        'Small' => 'sizeSmall',
                        'Large' => 'sizeLarge',
                        _ => 'sizeMedium',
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
          label: AppStrings.tr(ref, 'cancel'),
          onPressed: () => Navigator.pop(context),
        ),
      ],
    );
  }

  Future<void> _handleClearAllChats() async {
    final confirmed = await showAppDialog<bool>(
      context: context,
      title: AppStrings.tr(ref, 'clearAllChatsTitle'),
      icon: Icons.delete_sweep_outlined,
      iconColor: Colors.redAccent,
      contentText: AppStrings.tr(ref, 'clearAllChatsBody'),
      actions: [
        AppDialogAction(
          label: AppStrings.tr(ref, 'cancel'),
          onPressed: () => Navigator.pop(context, false),
        ),
        AppDialogAction(
          label: AppStrings.tr(ref, 'clearChatsAction'),
          isDestructive: true,
          onPressed: () => Navigator.pop(context, true),
        ),
      ],
    );

    if (confirmed == true && mounted) {
      await IsarDb.clearAllMessages();
      if (mounted) {
        showSnackBar(
          context: context,
          content: AppStrings.tr(ref, 'allChatsCleared'),
          type: SnacBarType.info,
        );
      }
    }
  }

  Future<void> _handleDeleteAllChats() async {
    final confirmed = await showAppDialog<bool>(
      context: context,
      title: AppStrings.tr(ref, 'deleteAllChatsTitle'),
      icon: Icons.delete_forever_rounded,
      iconColor: Colors.redAccent,
      contentText: AppStrings.tr(ref, 'deleteAllChatsBody'),
      actions: [
        AppDialogAction(
          label: AppStrings.tr(ref, 'cancel'),
          onPressed: () => Navigator.pop(context, false),
        ),
        AppDialogAction(
          label: AppStrings.tr(ref, 'deleteAllAction'),
          isDestructive: true,
          onPressed: () => Navigator.pop(context, true),
        ),
      ],
    );

    if (confirmed == true && mounted) {
      await IsarDb.clearAllMessages();
      if (mounted) {
        showSnackBar(
          context: context,
          content: AppStrings.tr(ref, 'allChatsDeleted'),
          type: SnacBarType.info,
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final themeMode = ref.watch(themeModeProvider);
    final themeTitle = themeMode == ThemeMode.system
        ? AppStrings.tr(ref, 'systemDefault')
        : (themeMode == ThemeMode.dark
            ? AppStrings.tr(ref, 'dark')
            : AppStrings.tr(ref, 'light'));

    String wallpaperLabel = _wallpaper;
    if (_wallpaper.startsWith('color_')) {
      wallpaperLabel = AppStrings.tr(ref, 'solidColor');
    } else if (_wallpaper.startsWith('/')) {
      wallpaperLabel = AppStrings.tr(ref, 'customPhoto');
    } else if (_wallpaper == 'Default') {
      wallpaperLabel = AppStrings.tr(ref, 'defaultText');
    } else if (_wallpaper == 'Custom Photo') {
      wallpaperLabel = AppStrings.tr(ref, 'customPhoto');
    }
    final fontSizeLabel = AppStrings.tr(
      ref,
      switch (_fontSize) {
        'Small' => 'sizeSmall',
        'Large' => 'sizeLarge',
        _ => 'sizeMedium',
      },
    );

    return Scaffold(
      appBar: AppBar(
        title: Text(AppStrings.tr(ref, 'chatsAndTheme')),
      ),
      body: SettingsGroupedList(
        children: [
          SettingsSectionHeader(title: AppStrings.tr(ref, 'display')),
          SettingsRow(
            icon: Icons.brightness_6_rounded,
            title: AppStrings.tr(ref, 'themeLabel'),
            subtitle: themeTitle,
            onTap: _showThemeDialog,
          ),
          SettingsRow(
            icon: Icons.wallpaper_rounded,
            title: AppStrings.tr(ref, 'chatWallpaper'),
            subtitle: wallpaperLabel,
            onTap: _showWallpaperPicker,
          ),
          const Divider(height: 1),
          SettingsSectionHeader(title: AppStrings.tr(ref, 'chatSettings')),
          SettingsRow(
            icon: Icons.keyboard_return_rounded,
            title: AppStrings.tr(ref, 'enterIsSend'),
            subtitle: AppStrings.tr(ref, 'enterIsSendSub'),
            showChevron: false,
            trailing: Switch(
              value: _enterIsSend,
              activeTrackColor: AppColors.primary,
              activeThumbColor: Colors.white,
              onChanged: (val) {
                setState(() => _enterIsSend = val);
                SharedPref.instance.setBool('chat_enter_is_send', val);
              },
            ),
          ),
          SettingsRow(
            icon: Icons.photo_library_outlined,
            title: AppStrings.tr(ref, 'mediaVisibility'),
            subtitle: AppStrings.tr(ref, 'mediaVisibilitySub'),
            showChevron: false,
            trailing: Switch(
              value: _mediaVisibility,
              activeTrackColor: AppColors.primary,
              activeThumbColor: Colors.white,
              onChanged: (val) {
                setState(() => _mediaVisibility = val);
                SharedPref.instance.setBool('chat_media_visibility', val);
                DeviceStorage.syncMediaVisibility();
              },
            ),
          ),
          SettingsRow(
            icon: Icons.format_size_rounded,
            title: AppStrings.tr(ref, 'fontSize'),
            subtitle: fontSizeLabel,
            onTap: _showFontSizeDialog,
          ),
          const Divider(height: 1),
          SettingsSectionHeader(title: AppStrings.tr(ref, 'chatHistory')),
          SettingsRow(
            icon: Icons.delete_sweep_outlined,
            title: AppStrings.tr(ref, 'clearAllChats'),
            subtitle: AppStrings.tr(ref, 'clearAllChatsSub'),
            isDestructive: true,
            onTap: _handleClearAllChats,
          ),
          SettingsRow(
            icon: Icons.delete_forever_rounded,
            title: AppStrings.tr(ref, 'deleteAllChats'),
            subtitle: AppStrings.tr(ref, 'deleteAllChatsSub'),
            isDestructive: true,
            onTap: _handleDeleteAllChats,
          ),
          const SizedBox(height: 40),
        ],
      ),
    );
  }
}
