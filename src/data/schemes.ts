import type { ChecklistEvaluatedItem, ReadinessStatus, SchemeDefinition, UploadedDocumentState } from '../types';
import { apiUrl } from '../utils/apiBase';

/**
 * Fetches all Central & State scheme definitions from the backend API (`/api/schemes`).
 * Supports optional query filters (level, state, sector, q).
 */
export async function fetchSchemesFromBackend(filters?: {
  level?: string;
  state?: string;
  sector?: string;
  q?: string;
}): Promise<SchemeDefinition[]> {
  const params = new URLSearchParams();
  if (filters?.level && filters.level !== 'all') params.set('level', filters.level);
  if (filters?.state && filters.state !== 'all') params.set('state', filters.state);
  if (filters?.sector && filters.sector !== 'All') params.set('sector', filters.sector);
  if (filters?.q?.trim()) params.set('q', filters.q.trim());

  const qs = params.toString();
  const res = await fetch(apiUrl(`/api/schemes${qs ? `?${qs}` : ''}`));
  if (!res.ok) {
    throw new Error(`Failed to load schemes from backend (${res.status})`);
  }
  const data = (await res.json()) as { schemes?: SchemeDefinition[] } | SchemeDefinition[];
  return Array.isArray(data) ? data : data.schemes ?? [];
}

/**
 * Deterministic checklist evaluator combining backend scheme rules, guided intake answers,
 * and confirmed document extraction fields. Never invents eligibility decisions.
 */
export function evaluateChecklist(
  scheme: SchemeDefinition,
  answers: Record<string, number>,
  doc: UploadedDocumentState | null
): ChecklistEvaluatedItem[] {
  return scheme.checklist.map((rule) => {
    let status: ReadinessStatus = rule.defaultStatus;
    let detail = rule.description;

    // 1. Apply guided intake answer linked to this checklist item
    const matchingQ = scheme.questions.find((q) => q.linkedChecklistId === rule.id);
    if (matchingQ && answers[matchingQ.id] !== undefined) {
      const chosen = matchingQ.options[answers[matchingQ.id]];
      if (chosen?.effectStatus) {
        status = chosen.effectStatus;
      }
      if (chosen?.effectNote) {
        detail = chosen.effectNote;
      }
    }

    // 2. Apply confirmed document extraction evidence for the first primary document item
    if (doc && doc.confirmed && doc.fields.length > 0 && rule === scheme.checklist[0]) {
      const summaryValues = doc.fields
        .slice(0, 2)
        .map((f) => f.value.trim())
        .filter(Boolean)
        .join(' · ');
      const hasUncertain = doc.fields.some((f) => f.needsCheck && f.confidence < 0.75);
      if (summaryValues) {
        status = hasUncertain ? 'needs_confirmation' : 'ready';
        detail = `Confirmed from ${doc.fileName}: ${summaryValues}.${hasUncertain ? ' Please double-check the flagged field.' : ''}`;
      }
    }

    return {
      id: rule.id,
      title: rule.title,
      status,
      detail,
      nextStepHint: rule.nextStepHint,
      sourceUrl: scheme.portalUrl,
      sourceLabel: scheme.portalLabel,
    };
  });
}

/**
 * Detects potential Aadhaar (12 digits), OTP, or bank account numbers in user text
 * so KaamSetu immediately protects citizen privacy before sending anything to the server.
 */
export function detectSensitiveNumbers(input: string): string | null {
  const cleaned = input.replace(/[\s-]/g, '');
  if (/\b\d{12}\b/.test(cleaned)) {
    return 'Privacy guard: Your text appears to include a 12-digit number (such as Aadhaar). Please remove Aadhaar numbers before asking — KaamSetu never needs them.';
  }
  if (/\b(otp|one\s*time\s*password)\s*[:=-]?\s*\d{4,6}\b/i.test(input)) {
    return 'Privacy guard: Please never share OTPs. Remove the OTP before continuing.';
  }
  if (/\b\d{13,18}\b/.test(cleaned)) {
    return 'Privacy guard: Your text appears to contain a bank account number. Please remove account numbers — share only whether DBT seeding is active.';
  }
  return null;
}

/**
 * Sanitizes text sent to the backend so accidental 12+ digit identifiers are masked.
 */
export function redactSensitiveNumbers(input: string): string {
  return input
    .replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, '[REDACTED-ID]')
    .replace(/\b\d{11,18}\b/g, '[REDACTED-NUMBER]')
    .replace(/(otp\s*[:=-]?\s*)\d{4,6}/gi, '$1[REDACTED]');
}
