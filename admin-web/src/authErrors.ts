export interface AdminAuthErrorInfo {
  code: string;
  title: string;
  message: string;
  domainToAuthorize?: string;
  canTryRedirect: boolean;
}

export function extractAuthErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string') {
    return (err as { code: string }).code;
  }
  const msg = err instanceof Error ? err.message : String(err || '');
  const match = msg.match(/\((auth\/[a-z0-9-]+)\)/i);
  return match ? match[1].toLowerCase() : 'auth/unknown';
}

export function resolveAuthorizedDomainSuggestion(hostname: string): string {
  const clean = (hostname || '').trim().toLowerCase();
  if (!clean) return 'localhost';
  if (clean.endsWith('.cloudshell.dev')) {
    return 'cloudshell.dev';
  }
  return clean;
}

export function formatAdminAuthError(err: unknown, hostname: string): AdminAuthErrorInfo {
  const code = extractAuthErrorCode(err);
  const cleanHost = (hostname || '').trim().toLowerCase();

  switch (code) {
    case 'auth/unauthorized-domain': {
      const suggested = resolveAuthorizedDomainSuggestion(cleanHost);
      const isCloudShell = cleanHost.endsWith('.cloudshell.dev');
      return {
        code,
        title: 'Domain not authorized in Firebase Auth',
        message: isCloudShell
          ? `Google Cloud Shell preview domains (${cleanHost}) are blocked by Firebase Auth until authorized. Add "${suggested}" in Firebase Console → Authentication → Settings → Authorized domains (covers both port 3000 and 3001), then click Sign in again.`
          : `The host "${cleanHost || 'this domain'}" is not listed in Firebase Authentication Authorized domains. Add "${suggested}" in Firebase Console → Authentication → Settings → Authorized domains, then retry.`,
        domainToAuthorize: suggested,
        canTryRedirect: false,
      };
    }
    case 'auth/popup-blocked':
      return {
        code,
        title: 'Sign-in popup was blocked',
        message:
          'Your browser blocked the Google sign-in popup window. Allow popups for this site or use full-page redirect sign-in below.',
        canTryRedirect: true,
      };
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return {
        code,
        title: 'Sign-in window closed',
        message:
          'The Google sign-in popup closed before completing authentication. Try again or use full-page redirect sign-in below.',
        canTryRedirect: true,
      };
    case 'auth/operation-not-allowed':
      return {
        code,
        title: 'Google Sign-In is disabled',
        message:
          'Enable the Google provider in Firebase Console → Authentication → Sign-in method, then try again.',
        canTryRedirect: false,
      };
    case 'auth/network-request-failed':
      return {
        code,
        title: 'Network error during sign-in',
        message:
          'Could not reach Firebase Authentication. Check your internet connection or VPN/firewall and retry.',
        canTryRedirect: true,
      };
    default: {
      const rawMsg = err instanceof Error ? err.message : String(err || 'Unable to sign in.');
      return {
        code,
        title: 'Google sign-in failed',
        message: rawMsg,
        canTryRedirect: true,
      };
    }
  }
}
