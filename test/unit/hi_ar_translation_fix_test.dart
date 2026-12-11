import 'package:flutter_test/flutter_test.dart';
import 'package:livocal/shared/utils/app_localizations.dart';

void main() {
  // Freelancer profile strings that were still English in Hindi/Arabic.
  const keys = [
    'takePhoto',
    'chooseFromGallery',
    'summaryGenerating',
    'caseStudiesLabel',
    'addCaseStudy',
    'caseClient',
    'caseResult',
    'caseTags',
    'coverImage',
    'chooseImage',
    'uploadingImage',
    'removeImage',
    'experienceLabel',
    'addExperience',
    'expRole',
    'expCompany',
    'expStart',
    'expEnd',
    'educationLabel',
    'addEducation',
    'eduSchool',
    'eduDegree',
    'certificationsLabel',
    'addCertification',
    'certName',
    'certIssuer',
    'certYear',
    'faqLabel',
    'addFaq',
    'faqQuestion',
    'faqAnswer',
    'accentLabel',
    'accentHint',
    'sectionOrder',
    'sectionAbout',
    'sectionExperience',
    'sectionServices',
    'sectionWork',
    'sectionCases',
    'sectionSkills',
    'sectionEducation',
    'sectionCertifications',
    'sectionReviews',
    'sectionFaq',
    'sendReminder',
    'reminderSent',
    'responseTime',
    'yearsExperience',
    'clientsCount',
    'sampleFiles',
    'attachDocument',
    'uploadingFile',
    'fileTypeNotAllowed',
    'removeFile',
    'uploadImage',
    'imageUploadNotConfigured',
    'photoUrlHint',
    'edit',
    'editExperience',
    'editEducation',
    'editCertification',
    'editFaq',
    'editCaseStudy',
    'editService',
    'editPortfolio',
    'sectionEmpty',
    'deleteItemTitle',
    'itemDeleted',
    'undo',
    'summaryConcise',
    'summaryFriendly',
    'summaryEmpty',
    'summaryUse',
    'summaryRegenerate',
  ];

  test('Hindi and Arabic no longer fall back to English profile strings', () {
    for (final lang in ['hi', 'ar']) {
      final dict = AppStrings.localizedValues[lang]!;
      final en = AppStrings.localizedValues['en']!;
      for (final key in keys) {
        expect(dict[key], isNot(equals(en[key])),
            reason: '$lang still uses English for $key');
      }
    }
  });
}
