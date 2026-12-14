/**
 * Synthetic content library for the governed campaign composer (step 8.52.3). The sections and media are fixtures: the
 * real repository, its approval lifecycle and its storage are later work. Ownership follows the institution to
 * department tree, so institution assets reach every department and a department asset stays with it unless shared.
 */
export const PACKAGE_ORG = 'admissions'

export const ORGS = Object.freeze({ institution: null, admissions: 'institution', nursing: 'institution' })

export const ORG_LABEL = Object.freeze({ institution: 'Institution', admissions: 'Admissions', nursing: 'Nursing' })

const section = (id, title, ownerOrg, extra = {}) => ({ id, title, version: 2, ownerOrg, status: 'approved', validUntil: '2027-12-31T00:00:00Z', text: {}, ...extra })

export const SECTIONS = Object.freeze({
  welcome: section('welcome', 'Welcome from the college', 'institution', { text: { default: 'Thank you for your interest in our college. We would like to tell you about studying here.', sms: 'Thanks for your interest in our college.' } }),
  deadlines: section('deadlines', 'Application dates', 'admissions', { text: { default: 'Applications for the fall term close on March 1. Start early so we can help.', sms: 'Applications close March 1.' } }),
  'nursing-tour': section('nursing-tour', 'Nursing open house', 'nursing', { text: { default: 'Join the nursing open house to meet faculty and see the skills lab.', sms: 'Nursing open house: ask us how to join.' } }),
  'nursing-scholarship': section('nursing-scholarship', 'Nursing scholarship note (shared with Admissions)', 'nursing', { sharedWith: ['admissions'], text: { default: 'Nursing applicants may also apply for a nursing scholarship.', sms: 'Ask about nursing scholarships.' } }),
  'unsubscribe-notice': section('unsubscribe-notice', 'How to opt out', 'institution', { text: { default: 'You can stop these messages at any time using the link in this message.', sms: 'Reply STOP to opt out.' } }),
  'old-offer': section('old-offer', 'Early-bird offer (ended)', 'institution', { validUntil: '2026-01-01T00:00:00Z', text: { default: 'Apply by January for a fee waiver.' } }),
  'draft-claim': section('draft-claim', 'Ranking claim (draft)', 'institution', { status: 'draft', text: { default: 'Ranked first in the region.' } }),
})

const media = (id, title, ownerOrg, extra) => ({ id, title, version: 1, ownerOrg, status: 'approved', ...extra })

export const MEDIA = Object.freeze({
  'campus-photo': media('campus-photo', 'Campus quad photo', 'institution', { kind: 'image', format: 'jpg', sizeBytes: 600_000, widthPx: 1080, heightPx: 1080, altText: 'Students walking across the campus quad in autumn' }),
  'banner-wide': media('banner-wide', 'Wide banner (4:1)', 'institution', { kind: 'image', format: 'png', sizeBytes: 900_000, widthPx: 4000, heightPx: 1000, altText: 'College banner' }),
  'photo-no-alt': media('photo-no-alt', 'Lab photo (no description yet)', 'admissions', { kind: 'image', format: 'jpg', sizeBytes: 500_000, widthPx: 1080, heightPx: 1080, altText: '' }),
  'tour-video': media('tour-video', 'Campus tour video', 'institution', { kind: 'video', format: 'mp4', sizeBytes: 12_000_000, widthPx: 1080, heightPx: 1920, durationSec: 45, transcriptRef: 'transcript-tour-v1' }),
})

export const REGISTRY = Object.freeze({ orgs: ORGS, sections: SECTIONS, media: MEDIA })

/** What each refusal means, in plain words, for the person composing. */
export const PACKAGE_PROBLEM_TEXT = Object.freeze({
  ORG_UNKNOWN: 'Your organization is not known.',
  AUTHOR_REQUIRED: 'The package needs an author.',
  CHANNEL_INVALID: 'Choose at least one channel from email, text message or Instagram.',
  COHORT_REQUIRED: 'Choose a published cohort. A campaign always goes to a cohort.',
  COHORT_NOT_PUBLISHED: 'That cohort is not published. Publish it first so it can be frozen with the package.',
  COHORT_PEOPLE_TYPE_MISMATCH: 'The people types do not match the cohort.',
  SECTION_REQUIRED: 'Choose at least one approved section. Text is written in sections, not typed in here.',
  SECTION_REQUIRED_MISSING: 'A section this kind of campaign must include is missing.',
  SECTION_UNKNOWN: 'That section is not in the library.',
  SECTION_NOT_APPROVED: 'That section is not approved yet.',
  SECTION_EXPIRED: 'That section is outside its valid dates.',
  SECTION_NOT_AUTHORIZED: 'Your organization may not use that section. It belongs to another department and is not shared with you.',
  MEDIA_UNKNOWN: 'That media is not in the library.',
  MEDIA_NOT_APPROVED: 'That media is not approved yet.',
  MEDIA_EXPIRED: 'That media is outside its valid dates.',
  MEDIA_NOT_AUTHORIZED: 'Your organization may not use that media.',
  MEDIA_KIND_NOT_ALLOWED: 'This channel cannot carry that kind of media.',
  MEDIA_FORMAT_NOT_ALLOWED: 'This channel does not accept that file format.',
  MEDIA_TOO_LARGE: 'The file is larger than this channel allows.',
  MEDIA_ASPECT_NOT_ALLOWED: 'The picture shape does not fit this channel.',
  MEDIA_DURATION_NOT_ALLOWED: 'The length does not fit this channel.',
  MEDIA_ALT_TEXT_REQUIRED: 'Add a description of the picture (alt text) before it can be used. It is needed for people who cannot see it.',
  MEDIA_TRANSCRIPT_REF_REQUIRED: 'Add a transcript before this video can be used. It is needed for people who cannot hear it.',
  CHANNEL_TEXT_MISSING: 'The chosen sections have no text for this channel.',
  CHANNEL_TEXT_TOO_LONG: 'The text is longer than this channel allows.',
})

export const CHANNEL_LABEL = Object.freeze({ email: 'Email', sms: 'Text message', instagram: 'Instagram' })

/** Which organizations each approver role decides for in this fixture tree. A role never decides for an organization it is not listed for. */
export const APPROVER_ORGS = Object.freeze({ 'enrollment-manager': ['admissions'], 'talent-lead': ['institution', 'nursing'] })

export const ROUTE_REASON_TEXT = Object.freeze({
  OWNERSHIP_SPANS_ORGS: 'It uses content from more than one department.',
  MULTIPLE_PEOPLE_TYPES: 'It reaches more than one kind of person.',
  HIGH_RISK_CHANNEL: 'It goes out on a public channel.',
})
