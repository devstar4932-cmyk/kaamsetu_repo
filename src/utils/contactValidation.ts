export interface MobileValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
}

const E164_REGEX = /^\+[1-9][0-9]{7,15}$/;
const INDIA_LOCAL_REGEX = /^[6-9][0-9]{9}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeMobileNumber(raw: string): MobileValidationResult {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[\s\-().]+/g, '');

  if (!cleaned) {
    return {
      valid: false,
      normalized: '',
      error: 'Enter a 10-digit Indian mobile number (or +91XXXXXXXXXX).',
    };
  }

  let candidate = cleaned;

  if (/^00/.test(candidate)) {
    candidate = '+' + candidate.slice(2);
  } else if (/^0[6-9][0-9]{9}$/.test(candidate)) {
    candidate = '+91' + candidate.slice(1);
  } else if (INDIA_LOCAL_REGEX.test(candidate)) {
    candidate = '+91' + candidate;
  } else if (/^91[6-9][0-9]{9}$/.test(candidate)) {
    candidate = '+' + candidate;
  }

  if (candidate.startsWith('+91')) {
    const national = candidate.slice(3);
    if (!INDIA_LOCAL_REGEX.test(national)) {
      return {
        valid: false,
        normalized: '',
        error: 'Indian mobile numbers must be 10 digits starting with 6, 7, 8, or 9.',
      };
    }
    return { valid: true, normalized: `+91${national}` };
  }

  if (!E164_REGEX.test(candidate)) {
    return {
      valid: false,
      normalized: '',
      error: 'Enter a valid mobile number in 10-digit or +<country><number> format.',
    };
  }

  return { valid: true, normalized: candidate };
}

export function maskMobileNumber(normalizedOrRaw: string): string {
  const res = normalizeMobileNumber(normalizedOrRaw);
  const value = res.valid ? res.normalized : String(normalizedOrRaw || '').trim();
  if (!value) return '';
  if (value.startsWith('+91') && value.length >= 13) {
    return `+91 ******${value.slice(-4)}`;
  }
  if (value.length <= 4) return '****';
  return `${value.slice(0, 3)}****${value.slice(-4)}`;
}

export function isValidEmailAddress(raw: string): boolean {
  const cleaned = String(raw || '').trim();
  if (!cleaned || cleaned.length > 160) return false;
  if (/[\r\n]/.test(cleaned)) return false;
  return EMAIL_REGEX.test(cleaned);
}
