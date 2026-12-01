import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';

import 'package:livocal/features/freelancer/models/freelancer_profile.dart';

void main() {
  test('case study attachments survive the Firestore round-trip', () {
    final profile = FreelancerProfile(
      ownerUid: 'uid-1',
      slug: 'shojib',
      username: 'shojib',
      displayName: 'Shojib',
      caseStudies: [
        jsonEncode({
          'title': 'Landing page',
          'client': 'Client',
          'files': [
            {
              'name': 'case-study.pdf',
              'url': 'https://example.com/case-study.pdf',
              'ext': 'pdf',
            },
            {
              'name': 'metrics.xlsx',
              'url': 'https://example.com/metrics.xlsx',
              'ext': 'xlsx',
            },
          ],
        }),
      ],
      updatedAt: DateTime(2026, 1, 1),
    );

    final entry = profile.caseEntries.single;
    expect(entry['files'], contains('case-study.pdf'));
    expect(jsonDecode(entry['files']!), hasLength(2));

    final restored = FreelancerProfile.fromMap('uid-1', profile.toMap());
    final files = jsonDecode(restored.caseEntries.single['files']!);
    expect(files, hasLength(2));
    expect(files[0]['name'], 'case-study.pdf');
    expect(files[1]['url'], 'https://example.com/metrics.xlsx');
  });

  test('legacy case studies without files get an empty list', () {
    final profile = FreelancerProfile(
      ownerUid: 'uid-1',
      slug: 'shojib',
      username: 'shojib',
      displayName: 'Shojib',
      caseStudies: const ['{"title":"Old case"}'],
      updatedAt: DateTime(2026, 1, 1),
    );

    expect(profile.caseEntries.single['files'], '[]');
  });
}
