/** What the buttons of rules 162 to 167 can refuse because of what they have in common (src/logic/maintenance/job-buttons.ts). */
export const JOB_BUTTON_REFUSALS = ['DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'DOCUMENT_BUSY'] as const;
/** What a button that begins or ends a standstill passes on from its hook (rule 169, src/logic/maintenance/standstills.ts). */
export const STANDSTILL_REFUSALS = ['STANDSTILL_OVERLAPS', 'STANDSTILL_IN_FUTURE', 'STANDSTILL_WITHOUT_LENGTH'] as const;
/** What the hooks of a reading can refuse (src/logic/maintenance/meters.ts). An action that writes one passes it on. */
export const READING_REFUSALS = ['MACHINE_INACTIVE', 'MACHINE_WITHOUT_METER', 'DATE_IN_FUTURE', 'READING_TOO_LOW', 'READING_TOO_HIGH', 'READING_TOO_FAST', 'DOCUMENT_BUSY'] as const;
