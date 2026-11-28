import 'dart:io';

import 'package:image_picker/image_picker.dart';

import 'package:livocal/features/chat/models/attachement.dart';
import 'package:livocal/shared/services/document_upload_service.dart';
import 'package:livocal/shared/services/image_upload_service.dart';
import 'package:livocal/shared/services/private_file_service.dart';

/// Uploads chat photos and files.
///
/// Private Supabase storage is preferred; while it is not configured the
/// existing Cloudinary path keeps chats working.
class ChatMediaUploadService {
  ChatMediaUploadService._();

  static Future<String> upload(
    File file,
    AttachmentType type, {
    required String peerId,
  }) async {
    try {
      return await PrivateFileService.upload(file, peerId: peerId);
    } on PrivateFileException catch (e) {
      if (e.code != 'not_configured') rethrow;
    }
    if (type == AttachmentType.image) {
      return ImageUploadService.upload(XFile(file.path), folder: 'chat');
    }
    return DocumentUploadService.uploadFile(file, folder: 'chat');
  }
}
