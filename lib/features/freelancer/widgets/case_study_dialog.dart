import 'dart:convert';

import 'package:flutter/material.dart';

import 'package:livocal/shared/utils/app_localizations.dart';
import 'package:livocal/shared/widgets/document_upload_button.dart';
import 'package:livocal/shared/widgets/image_upload_button.dart';

/// Collects one case study (image + public sample documents).
Future<Map<String, String>?> showCaseStudyDialog(
  BuildContext context, {
  required String ownerUid,
  Map<String, String>? existing,
}) {
  final lang = Localizations.localeOf(context).languageCode;
  String t(String key) => AppStrings.get(key, lang);
  final title = TextEditingController(text: existing?['title'] ?? '');
  final client = TextEditingController(text: existing?['client'] ?? '');
  final problem = TextEditingController(text: existing?['problem'] ?? '');
  final result = TextEditingController(text: existing?['result'] ?? '');
  final url = TextEditingController(text: existing?['url'] ?? '');
  final tags = TextEditingController(text: existing?['tags'] ?? '');
  var imageUrl = existing?['imageUrl'] ?? '';
  final files = _decodeFiles(existing?['files']);

  return showDialog<Map<String, String>>(
    context: context,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setState) {
        final hint = Theme.of(ctx).hintColor;
        Widget field(TextEditingController c, String key, {int lines = 1}) {
          return Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: TextField(
              controller: c,
              maxLines: lines,
              decoration: InputDecoration(isDense: true, labelText: t(key)),
            ),
          );
        }

        return AlertDialog(
          title:
              Text(existing == null ? t('addCaseStudy') : t('editCaseStudy')),
          content: SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                field(title, 'caseTitle'),
                field(client, 'caseClient'),
                field(problem, 'caseProblem', lines: 2),
                field(result, 'caseResult', lines: 2),
                field(url, 'caseLink'),
                field(tags, 'caseTags'),
                if (imageUrl.isNotEmpty)
                  ClipRRect(
                    borderRadius: BorderRadius.circular(10),
                    child: Image.network(
                      imageUrl,
                      height: 100,
                      width: double.infinity,
                      fit: BoxFit.cover,
                      errorBuilder: (_, __, ___) => const SizedBox.shrink(),
                    ),
                  ),
                const SizedBox(height: 8),
                SizedBox(
                  width: double.infinity,
                  child: ImageUploadButton(
                    folder: 'cases',
                    t: t,
                    onUploaded: (value) => setState(() => imageUrl = value),
                  ),
                ),
                const SizedBox(height: 14),
                Text(
                  t('sampleFiles').toUpperCase(),
                  style: TextStyle(
                    fontSize: 10,
                    letterSpacing: 0.6,
                    fontWeight: FontWeight.w700,
                    color: hint,
                  ),
                ),
                const SizedBox(height: 6),
                if (files.isNotEmpty)
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: [
                      for (final file in files)
                        InputChip(
                          label: ConstrainedBox(
                            constraints: const BoxConstraints(maxWidth: 190),
                            child: Text(
                              file['name'] ?? '',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(fontSize: 11),
                            ),
                          ),
                          deleteIcon: const Icon(
                            Icons.close_rounded,
                            size: 14,
                          ),
                          deleteButtonTooltipMessage: t('removeFile'),
                          onDeleted: () => setState(() => files.remove(file)),
                        ),
                    ],
                  ),
                const SizedBox(height: 6),
                DocumentUploadButton(
                  t: t,
                  onUploaded: (file) => setState(() => files.add(file)),
                ),
                const SizedBox(height: 4),
                Text(
                  t('docHint'),
                  style: TextStyle(fontSize: 10, color: hint),
                ),
                const SizedBox(height: 4),
                Row(
                  children: [
                    Icon(Icons.public, size: 12, color: hint),
                    const SizedBox(width: 4),
                    Expanded(
                      child: Text(
                        t('docPublicHint'),
                        style: TextStyle(fontSize: 10, color: hint),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(),
              child: Text(t('cancel')),
            ),
            FilledButton(
              onPressed: () {
                final value = title.text.trim();
                if (value.isEmpty) return;
                Navigator.of(ctx).pop({
                  'title': value,
                  'client': client.text.trim(),
                  'problem': problem.text.trim(),
                  'result': result.text.trim(),
                  'imageUrl': imageUrl,
                  'url': url.text.trim(),
                  'tags': tags.text.trim(),
                  'files': jsonEncode(files),
                });
              },
              child: Text(t('save')),
            ),
          ],
        );
      },
    ),
  );
}

List<Map<String, String>> _decodeFiles(String? raw) {
  if (raw == null || raw.isEmpty) return [];
  try {
    final value = jsonDecode(raw);
    if (value is! List) return [];
    return value
        .whereType<Map>()
        .map((item) => {
              'name': (item['name'] ?? '').toString(),
              'url': (item['url'] ?? '').toString(),
              'ext': (item['ext'] ?? '').toString(),
            })
        .where((file) => (file['url'] ?? '').isNotEmpty)
        .toList();
  } catch (_) {
    return [];
  }
}
