import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:file_picker/file_picker.dart';
import 'package:image_picker/image_picker.dart';
import 'package:permission_handler/permission_handler.dart';

import 'abc.dart';

Future<List<File>?> pickMultimedia() async {
  if (Platform.isIOS && !await hasPermission(Permission.photos)) return null;

  final picker = ImagePicker();

  try {
    final List<XFile> media = await picker.pickMultipleMedia();
    return media.isNotEmpty ? media.map((e) => File(e.path)).toList() : null;
  } catch (e) {
    debugPrint('pickMultimedia error: $e');
    return null;
  }
}

Future<File?> pickImageFromGallery() async {
  if (Platform.isIOS && !await hasPermission(Permission.photos)) return null;

  final ImagePicker picker = ImagePicker();
  final XFile? image = await picker.pickImage(source: ImageSource.gallery);

  return image != null ? File(image.path) : null;
}

Future<File?> capturePhoto() async {
  if (!await hasPermission(Permission.camera)) return null;

  final ImagePicker picker = ImagePicker();
  final XFile? image = await picker.pickImage(source: ImageSource.camera);

  return image != null ? File(image.path) : null;
}

Future<List<File>?> pickFiles({
  required FileType type,
}) async {
  try {
    FilePickerResult? result = await FilePicker.platform.pickFiles(
      type: type,
      allowCompression: false,
      allowMultiple: true,
      withData: true,
    );

    if (result == null) {
      debugPrint('[pickFiles] result=null');
      return null;
    }
    debugPrint(
      '[pickFiles] count=${result.files.length} '
      '${result.files.map((f) => '${f.name}|path=${f.path}|bytes=${f.bytes?.length}').join(', ')}',
    );
    final files = <File>[];
    for (final picked in result.files) {
      final path = picked.path;
      if (path != null && path.isNotEmpty && File(path).existsSync()) {
        files.add(File(path));
        continue;
      }
      final bytes = picked.bytes;
      if (bytes == null || bytes.isEmpty) continue;
      final safeName = picked.name.replaceAll(RegExp(r'[^\w.\- ]'), '_');
      final temp = File('${Directory.systemTemp.path}/$safeName');
      await temp.writeAsBytes(bytes, flush: true);
      files.add(temp);
    }
    return files.isNotEmpty ? files : null;
  } catch (e) {
    debugPrint('pickFiles error: $e');
    return null;
  }
}
