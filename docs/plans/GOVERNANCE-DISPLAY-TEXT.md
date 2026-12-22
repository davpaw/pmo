# Governance display text

Four governance renderers contain local HTML entity decoding chains that trip the G-010 repository guard. The authoring and standalone views also decode ampersand first, allowing a literal entity spelling to lose a level during display.

Use shared locale formatting to obtain plain text before composing labels or nested messages. Preserve existing escaped rendering for HTML consumers, plural and date formatting, validation limits and accessibility labels. Exercise literal entity spellings alongside ampersands and quotes. Run the existing escape guard, shared locale tests and governance suite. Keep the G-010 allowlist intact.
