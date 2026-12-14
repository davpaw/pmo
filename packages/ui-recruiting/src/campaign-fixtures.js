/**
 * Synthetic content library for the governed campaign composer (step 8.52.3). The sections and media are fixtures: the
 * real repository, its approval lifecycle and its storage are later work. Ownership follows the institution to
 * department tree, so institution assets reach every department and a department asset stays with it unless shared.
 */
export const PACKAGE_ORG = 'admissions'

export const ORGS = Object.freeze({ institution: null, admissions: 'institution', nursing: 'institution' })

/** The organization ids; their names are catalogue messages. */
export const ORG_LABEL = Object.freeze({ institution: 'institution', admissions: 'admissions', nursing: 'nursing' })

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

// Every word shown for a code, a channel, a section or a media item is in campaign-copy.js (G-036).

/** Which organizations each approver role decides for in this fixture tree. A role never decides for an organization it is not listed for. */
export const APPROVER_ORGS = Object.freeze({ 'enrollment-manager': ['admissions'], 'talent-lead': ['institution', 'nursing'] })
