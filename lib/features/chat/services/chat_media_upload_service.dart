import 'dart:io';

import 'package:image_picker/image_picker.dart';

import 'package:livocal/features/chat/models/attachement.dart';
import 'package:livocal/shared/services/document_upload_service.dart';
import 'package:livocal/shared/services/image_upload_service.dart';

/// Uploads chat photos and files through the signed relay → Cloudinary.
class ChatMediaUploadService {
  ChatMediaUploadService._();

  static Future<String> upload(File file, AttachmentType type) {
    if (type == AttachmentType.image) {
      return ImageUploadService.upload(XFile(file.path), folder: 'chat');
    }
    return DocumentUploadService.uploadFile(file, folder: 'chat');
  }
}
