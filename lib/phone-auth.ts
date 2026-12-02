import { Auth, ConfirmationResult, RecaptchaVerifier, signInWithPhoneNumber } from 'firebase/auth';
import type { MutableRefObject } from 'react';
import { clearRecaptchaSlot, createFreshRecaptcha } from '@/lib/recaptcha';
import { normalizePhoneToE164 } from '@/lib/formatters';

export interface SendOtpOutcome {
  mode: 'firebase' | 'mock' | 'localhost-fallback';
  e164Phone: string;
  confirmationResult: ConfirmationResult | null;
  notice?: string;
}

/**
 * Normalizes the customer mobile input to strict E.164 (+91...) and dispatches
 * a Firebase Phone Auth OTP via invisible reCAPTCHA without silently masking errors.
 */
const ALLOW_DEV_AUTH_MOCK =
  process.env.NODE_ENV === 'development' && process.env.NEXT_PUBLIC_MOCK_FALLBACK === 'true';

export async function sendFirebasePhoneOtp({
  auth,
  phoneInput,
  containerId,
  recaptchaRef,
}: {
  auth: Auth | undefined;
  phoneInput: string;
  containerId: string;
  recaptchaRef: MutableRefObject<RecaptchaVerifier | null>;
}): Promise<SendOtpOutcome> {
  const e164Phone = normalizePhoneToE164(phoneInput);
  if (!e164Phone) {
    throw new Error('Enter a valid 10-digit Indian mobile number (e.g. +91 98765 43210).');
  }

  if (ALLOW_DEV_AUTH_MOCK) {
    return { mode: 'mock', e164Phone, confirmationResult: null };
  }

  if (!auth) {
    throw new Error('Firebase Auth is not initialized. Refresh the page and try again.');
  }

  try {
    const verifier = createFreshRecaptcha(auth, containerId, recaptchaRef);
    await verifier.render();
    const confirmationResult = await signInWithPhoneNumber(auth, e164Phone, verifier);
    return { mode: 'firebase', e164Phone, confirmationResult };
  } catch (err: unknown) {
    clearRecaptchaSlot(containerId, recaptchaRef);
    const fbErr = err as { code?: string; message?: string };
    const code = fbErr?.code || '';

    if (code === 'auth/operation-not-allowed' || code === 'auth/billing-not-enabled') {
      const isLocalhost =
        process.env.NODE_ENV === 'development' &&
        typeof window !== 'undefined' &&
        (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
      if (isLocalhost) {
        return {
          mode: 'localhost-fallback',
          e164Phone,
          confirmationResult: null,
          notice: 'Live SMS blocked on localhost. Enter Firebase test code (123456).',
        };
      }
      throw new Error(
        code === 'auth/billing-not-enabled'
          ? 'Live SMS requires active Firebase Blaze billing verification or configured test numbers in Firebase Console.'
          : 'SMS for India (+91) is not enabled in Firebase Console → Authentication → Settings → SMS region policy.'
      );
    }

    throw new Error(mapFirebasePhoneAuthError(code, fbErr?.message));
  }
}

export function mapFirebasePhoneAuthError(code: string, fallbackMessage?: string): string {
  const tag = code ? ` [${code}]` : '';
  switch (code) {
    case 'auth/invalid-phone-number':
      return `Invalid mobile number format. Enter a 10-digit Indian number or +91 format.${tag}`;
    case 'auth/too-many-requests':
    case 'auth/quota-exceeded':
      return `Too many OTP requests or SMS quota reached. Wait 15 minutes or try another number.${tag}`;
    case 'auth/captcha-check-failed':
    case 'auth/invalid-app-credential':
    case 'auth/missing-client-identifier':
      return `reCAPTCHA verification failed. Set Browser API key Application restrictions to None (or Save allowed websites and wait 5 min) and confirm localhost + ifaqa.in are in Firebase Authorized Domains.${tag}`;
    case 'auth/unauthorized-domain':
      return `This domain is not authorized in Firebase Console → Authentication → Settings → Authorized domains.${tag}`;
    case 'auth/network-request-failed':
      return `Network error contacting Google Firebase. Check your internet connection and try again.${tag}`;
    default:
      return `${fallbackMessage || 'Unable to send OTP via Firebase.'}${tag}`;
  }
}
