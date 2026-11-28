import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'package:livocal/shared/services/document_upload_service.dart';

/// Outlined button that picks a PDF/Office/CSV/ZIP sample and uploads it.
class DocumentUploadButton extends StatefulWidget {
  final String Function(String key) t;
  final void Function(Map<String, String> file) onUploaded;

  const DocumentUploadButton({
    super.key,
    required this.t,
    required this.onUploaded,
  });

  @override
  State<DocumentUploadButton> createState() => _DocumentUploadButtonState();
}

class _DocumentUploadButtonState extends State<DocumentUploadButton> {
  bool _uploading = false;

  Future<void> _attach() async {
    if (_uploading) return;
    HapticFeedback.lightImpact();
    setState(() => _uploading = true);
    try {
      final file = await DocumentUploadService.pickAndUpload();
      if (mounted) widget.onUploaded(file);
    } on DocumentUploadException catch (e) {
      if (e.code == 'cancelled' || !mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(DocumentUploadService.message(e, widget.t)),
          duration: const Duration(seconds: 4),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(DocumentUploadService.message(e, widget.t)),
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
      onPressed: _uploading ? null : _attach,
      icon: _uploading
          ? const SizedBox(
              width: 14,
              height: 14,
              child: CircularProgressIndicator(strokeWidth: 2),
            )
          : const Icon(Icons.attach_file_rounded, size: 17),
      label: Text(
        widget.t(_uploading ? 'uploadingFile' : 'attachDocument'),
        style: const TextStyle(fontSize: 11.5),
        overflow: TextOverflow.ellipsis,
      ),
    );
  }
}
