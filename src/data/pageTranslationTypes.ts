export interface PageStrings {
  // Header & Footer & Common
  saveBtn: string;
  syncedLabel: string;
  newCheckShort: string;
  backToHome: string;
  guidedFlowTitle: string;
  stepByStepIntake: string;
  ocrReviewSub: string;
  verifiedLabel: string;
  footerText: string;
  footerDirectory: string;
  footerWorkspace: string;
  footerVoice: string;
  footerReport: string;
  stopLabel: string;
  listenLabel: string;
  discardLabel: string;
  sendLabel: string;
  prepareBtn: string;
  prepareNowBtn: string;
  officialSource: string;
  allSchemes: string;
  centralGovt: string;
  stateGovt: string;
  allSectors: string;
  sectorAgriculture: string;
  sectorHealth: string;
  sectorWelfare: string;
  sectorHousing: string;
  sectorEducation: string;
  sectorEmployment: string;

  // Notice bar per view
  noticeDirectory: string;
  noticeIntake: string;
  noticeIntakeBadge: string;
  noticeDocument: string;
  noticeDocumentBadge: string;
  noticeReport: string;
  noticeVoice: string;
  noticeVoiceBadge: string;
  badgeFirestoreSynced: string;
  badgeSessionMemory: string;
  badgeDbSchemesTpl: string;

  // Status badges
  statusReady: string;
  statusNeedsConfirmation: string;
  statusMissing: string;
  statusNotChecked: string;

  // Home Hub
  matchingSchemes: string;
  noSchemeMatchTpl: string;
  clearSearch: string;
  howTitle: string;
  howSub: string;
  step1Label: string;
  step1Title: string;
  step1Desc: string;
  step1Cta: string;
  step2Label: string;
  step2Title: string;
  step2Desc: string;
  step2Cta: string;
  step3Label: string;
  step3Title: string;
  step3Desc: string;
  step3Cta: string;
  readyOfTotalTpl: string;
  noDocUploadedYet: string;
  docConfirmedTpl: string;
  needsCheckCountTpl: string;
  missingCountTpl: string;
  allItemsChecked: string;
  openWorkspaceBtn: string;
  privacyBullet1: string;
  privacyBullet2: string;
  privacyBullet3: string;

  // Directory
  dirTitle: string;
  dirSub: string;
  dirSearchPlaceholder: string;
  dirDbHeading: string;
  dirDbCountTpl: string;
  dirScheduledTpl: string;
  dirDbDesc: string;
  dirRunSyncNow: string;
  dirSyncing: string;
  dirSignInToSync: string;
  dirDiscoverPlaceholder: string;
  dirDiscoverBtn: string;
  dirDiscovering: string;
  dirShowingTpl: string;
  dirResetFilters: string;
  dirEmptyTitle: string;
  dirEmptySubTpl: string;
  dirShowAllBtn: string;
  dirDbBadge: string;

  // Guided Intake
  intakeQuestionTpl: string;
  intakePrev: string;
  intakeSkip: string;
  intakeNext: string;
  intakeGenerate: string;
  intakeSnapshotTitle: string;
  intakeInProgress: string;
  intakePending: string;
  intakeCurrent: string;
  intakeAnswered: string;
  intakeNextBadge: string;
  intakeHaveDoc: string;
  intakeUploadPhoto: string;

  // Document Confirmation
  docReplaceFile: string;
  docUploadTitleTpl: string;
  docUploadReading: string;
  docUploadHintTpl: string;
  docChooseFile: string;
  docTrySampleTpl: string;
  docFixSub: string;
  docFieldsReadTpl: string;
  docCheckBadgeTpl: string;
  docNeedsCheckBadgeTpl: string;
  docVerySureTpl: string;
  docConfirmCheckbox: string;
  docWaitingTitle: string;
  docWaitingSubTpl: string;
  docBackWorkspace: string;

  // Readiness Report
  reportSummaryTpl: string;
  reportStopReading: string;
  reportPrint: string;
  reportGroupReady: string;
  reportGroupConfirm: string;
  reportGroupMissing: string;
  reportGroupNotChecked: string;
  reportRunAgain: string;
  reportUploadReview: string;
  reportClearStartNew: string;
  reportVerifyTitle: string;
  reportVerifySub: string;
  reportCheckUpdates: string;
  reportCheckingSources: string;
  reportNoConfirmItems: string;
  reportConfirmSummaryTpl: string;
  reportMissingSummaryTpl: string;

  // Voice Assistant
  voiceRecordAsk: string;
  voiceLiveVoice: string;
  voiceConnecting: string;
  voiceLiveActiveTpl: string;
  voiceTranscribingTpl: string;
  voiceRecordingTpl: string;
  voiceStartLive: string;
  voiceTypePlaceholderTpl: string;
  voiceYouAsked: string;
  voiceCommonTitle: string;
  voiceAnswerTitle: string;
  voicePreparingAudio: string;
  voiceUploadPhoto: string;
  voiceOpenReport: string;
  voiceDefaultTranscriptTpl: string;
  voiceDefaultAnswerTpl: string;
  voiceQuick1: string;
  voiceQuick2: string;
  voiceQuick3: string;

  // Preparation Workspace
  wsActiveSchemeLabel: string;
  wsPromptDocs: string;
  wsPromptDbt: string;
  wsPromptGuided: string;
  wsGuidanceTitleTpl: string;
  wsGuidanceNote: string;
  wsConfirmDetailsTitle: string;
  wsNoDocNote: string;
  wsLoadSample: string;
  wsReviewFullDoc: string;
  wsUploadPdfPhoto: string;
  wsReadyBadgeTpl: string;
  wsCheckingInTpl: string;
  wsRecordingStop: string;
}

export const RTL_LANGUAGES = new Set(['ur', 'ks', 'sd']);

export function isRtlLanguage(code: string): boolean {
  return RTL_LANGUAGES.has(code);
}

export function formatStr(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(vars[key] ?? ''));
}
