import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'package:livocal/shared/services/image_upload_service.dart';

/// Outlined button that picks an image (gallery or camera) and uploads it.
///
/// Used by the profile photo, cover, portfolio and case-study editors.
class ImageUploadButton extends StatefulWidget {
  final String folder;
  final String Function(String key) t;
  final void Function(String url) onUploaded;
  final String labelKey;
  final bool allowCamera;

  const ImageUploadButton({
    super.key,
    required this.folder,
    required this.t,
    required this.onUploaded,
    this.labelKey = 'uploadImage',
    this.allowCamera = true,
  });

  @override
  State<ImageUploadButton> createState() => _ImageUploadButtonState();
}

class _ImageUploadButtonState extends State<ImageUploadButton> {
  bool _uploading = false;

  Future<void> _choose() async {
    if (_uploading) return;
    final source = await showModalBottomSheet<bool>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              leading: const Icon(Icons.photo_library_outlined),
              title: Text(widget.t('chooseFromGallery')),
              onTap: () => Navigator.of(ctx).pop(false),
            ),
            if (widget.allowCamera)
              ListTile(
                leading: const Icon(Icons.photo_camera_outlined),
                title: Text(widget.t('takePhoto')),
                onTap: () => Navigator.of(ctx).pop(true),
              ),
            const SizedBox(height: 6),
          ],
        ),
      ),
    );
    if (source == null || !mounted) return;
    await _upload(camera: source);
  }

  Future<void> _upload({required bool camera}) async {
    HapticFeedback.lightImpact();
    setState(() => _uploading = true);
    try {
      final url = await ImageUploadService.pickAndUpload(
        folder: widget.folder,
        camera: camera,
      );
      if (url != null && mounted) widget.onUploaded(url);
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(ImageUploadService.message(e, widget.t)),
          duration: const Duration(seconds: 4),
        ),
      );
    } finally {
      if (mounted) setState(() => _uploading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return OutlinedButton.icon(
      onPressed: _uploading ? null : _choose,
      icon: _uploading
          ? const SizedBox(
              width: 14,
              height: 14,
              child: CircularProgressIndicator(strokeWidth: 2),
            )
          : const Icon(Icons.photo_library_outlined, size: 16),
      label: Text(
        widget.t(_uploading ? 'uploadingImage' : widget.labelKey),
        style: const TextStyle(fontSize: 11.5),
        overflow: TextOverflow.ellipsis,
      ),
    );
  }
}
