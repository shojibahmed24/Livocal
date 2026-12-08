import 'package:flutter_test/flutter_test.dart';
import 'package:livocal/features/freelancer/models/freelancer_profile.dart';

void main() {
  group('empty placeholder entries', () {
    FreelancerProfile blankProfile() {
      return FreelancerProfile(
        ownerUid: 'u',
        slug: 'u',
        displayName: 'Nargis',
        services: ['{"title":"","from":""}'],
        experience: [
          '{"role":"","company":"","start":"","end":"","summary":""}',
        ],
        portfolio: ['{"label":"","url":"","imageUrl":""}'],
        education: ['{"school":"","degree":"","start":"","end":""}'],
        certifications: ['{"name":"","issuer":"","year":""}'],
        faq: ['{"question":"","answer":""}'],
        caseStudies: [
          '{"title":"","client":"","problem":"","result":"","imageUrl":"","url":"","tags":"","files":"[]"}',
        ],
        updatedAt: DateTime(2026, 12, 8),
      );
    }

    test('blank section rows are hidden from the editor', () {
      final profile = blankProfile();

      expect(profile.serviceEntries, isEmpty);
      expect(profile.experienceEntries, isEmpty);
      expect(profile.portfolioEntries, isEmpty);
      expect(profile.educationEntries, isEmpty);
      expect(profile.certificationEntries, isEmpty);
      expect(profile.faqEntries, isEmpty);
      expect(profile.caseEntries, isEmpty);
    });

    test('real entries are kept', () {
      final profile = FreelancerProfile(
        ownerUid: 'u',
        slug: 'u',
        displayName: 'Nargis',
        services: ['{"title":"Web design","from":"25"}'],
        experience: ['{"role":"Designer","company":"Livocal"}'],
        updatedAt: DateTime(2026, 12, 8),
      );

      expect(profile.serviceEntries.single['title'], 'Web design');
      expect(profile.experienceEntries.single['role'], 'Designer');
    });

    test('hasPublicContent ignores blank placeholders', () {
      expect(blankProfile().hasPublicContent, isFalse);

      final real = FreelancerProfile(
        ownerUid: 'u',
        slug: 'u',
        displayName: 'Nargis',
        services: ['{"title":"Web design","from":"25"}'],
        updatedAt: DateTime(2026, 12, 8),
      );
      expect(real.hasPublicContent, isTrue);
    });
  });

  group('FreelancerProfile.mergeMissingFrom', () {
    FreelancerProfile profile({
      String headline = '',
      String responseTime = '',
      int projects = 0,
      List<String> skills = const [],
    }) {
      return FreelancerProfile(
        ownerUid: 'u',
        slug: 'u',
        displayName: 'Shojib',
        headline: headline,
        responseTime: responseTime,
        projectsDone: projects,
        skills: skills,
        updatedAt: DateTime(2026, 11, 27),
      );
    }

    test('fills empty fields from the cloud copy', () {
      final local = profile();
      final remote = profile(
        headline: 'Flutter developer',
        responseTime: 'within 2 hours',
        projects: 25,
        skills: ['Flutter', 'Dart'],
      );

      local.mergeMissingFrom(remote);

      expect(local.responseTime, 'within 2 hours');
      expect(local.projectsDone, 25);
      expect(local.skills, ['Flutter', 'Dart']);
      expect(local.headline, 'Flutter developer');
    });

    test('never overwrites non-empty local values', () {
      final local = profile(headline: 'Local headline', projects: 3);
      final remote = profile(headline: 'Remote headline', projects: 99);

      local.mergeMissingFrom(remote);

      expect(local.headline, 'Local headline');
      expect(local.projectsDone, 3);
    });

    test('real local sections win over blank cloud placeholders', () {
      final local = FreelancerProfile(
        ownerUid: 'u',
        slug: 'u',
        displayName: 'Nargis',
        headline: 'Designer',
        services: ['{"title":"Web design","from":"25"}'],
        experience: ['{"role":"Designer","company":"Livocal"}'],
        portfolio: ['{"label":"Case one","url":"https://x"}'],
        education: ['{"school":"DU","degree":"BSc"}'],
        certifications: ['{"name":"Flutter"}'],
        faq: ['{"question":"Rate?","answer":"25"}'],
        caseStudies: ['{"title":"Launch","client":"A"}'],
        updatedAt: DateTime(2026, 12, 8),
      );
      final remote = FreelancerProfile(
        ownerUid: 'u',
        slug: 'u',
        displayName: 'Nargis',
        services: ['{"title":"","from":""}'],
        experience: ['{"role":"","company":""}'],
        portfolio: ['{"label":"","url":""}'],
        education: ['{"school":"","degree":""}'],
        certifications: ['{"name":"","issuer":""}'],
        faq: ['{"question":"","answer":""}'],
        caseStudies: ['{"title":"","client":""}'],
        updatedAt: DateTime(2026, 12, 9),
      );

      remote.mergeMissingFrom(local);

      expect(remote.headline, 'Designer');
      expect(remote.serviceEntries.single['title'], 'Web design');
      expect(remote.experienceEntries.single['role'], 'Designer');
      expect(remote.portfolioEntries.single['label'], 'Case one');
      expect(remote.educationEntries.single['school'], 'DU');
      expect(remote.certificationEntries.single['name'], 'Flutter');
      expect(remote.faqEntries.single['question'], 'Rate?');
      expect(remote.caseEntries.single['title'], 'Launch');
    });

    test('copies new sections when local is empty', () {
      final local = profile();
      final remote = FreelancerProfile(
        ownerUid: 'u',
        slug: 'u',
        displayName: 'Shojib',
        education: ['{"school":"DU","degree":"BSc"}'],
        certifications: ['{"name":"Flutter"}'],
        faq: ['{"question":"Rate?","answer":"USD 20"}'],
        accentColor: 'violet',
        sectionOrder: ['about', 'experience'],
        updatedAt: DateTime(2026, 11, 27),
      );

      local.mergeMissingFrom(remote);

      expect(local.educationEntries.first['school'], 'DU');
      expect(local.certificationEntries.first['name'], 'Flutter');
      expect(local.faqEntries.first['question'], 'Rate?');
      expect(local.accentColor, 'violet');
      expect(local.sectionOrder, ['about', 'experience']);
    });
  });
}
