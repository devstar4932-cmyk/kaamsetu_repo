/**
 * Pure PCM audio conversion, resampling, and WebSocket close-diagnostic utilities
 * used by the browser Live Voice client (16kHz Int16 capture, 24kHz Int16 playback).
 */

/**
 * Downsamples (or resamples) mono Float32 PCM samples from `inputSampleRate`
 * to `targetSampleRate` (default 16000 Hz required by Gemini Live API).
 * Uses box-averaging when downsampling to avoid high-frequency aliasing.
 */
export function downsampleFloat32(
  samples: Float32Array,
  inputSampleRate: number,
  targetSampleRate: number = 16000
): Float32Array {
  if (
    samples.length === 0 ||
    !Number.isFinite(inputSampleRate) ||
    !Number.isFinite(targetSampleRate) ||
    inputSampleRate <= 0 ||
    targetSampleRate <= 0 ||
    inputSampleRate === targetSampleRate
  ) {
    return samples;
  }

  const ratio = inputSampleRate / targetSampleRate;
  const outputLength = Math.max(1, Math.round(samples.length / ratio));
  const result = new Float32Array(outputLength);

  if (ratio > 1) {
    for (let i = 0; i < outputLength; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.min(samples.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
      let sum = 0;
      for (let j = start; j < end; j++) {
        sum += samples[j];
      }
      result[i] = sum / (end - start);
    }
    return result;
  }

  // Linear interpolation if hardware rate is lower than targetSampleRate
  for (let i = 0; i < outputLength; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const a = samples[idx] ?? 0;
    const b = samples[Math.min(samples.length - 1, idx + 1)] ?? a;
    result[i] = a + (b - a) * frac;
  }
  return result;
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof btoa === 'function') {
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const slice = bytes.subarray(i, Math.min(bytes.length, i + chunkSize));
      binary += String.fromCharCode(...slice);
    }
    return btoa(binary);
  }
  return Buffer.from(bytes).toString('base64');
}

function base64ToBytes(base64: string): Uint8Array {
  if (typeof atob === 'function') {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }
  return new Uint8Array(Buffer.from(base64, 'base64'));
}

/**
 * Encodes Float32Array [-1, 1] samples into little-endian 16-bit PCM Base64.
 */
export function float32ToPcm16Base64(float32: Float32Array): string {
  const buffer = new ArrayBuffer(float32.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return bytesToBase64(new Uint8Array(buffer));
}

/**
 * Decodes little-endian 16-bit PCM Base64 into Float32Array backed by ArrayBuffer.
 */
export function base64PcmToFloat32(base64: string): Float32Array<ArrayBuffer> {
  const bytes = base64ToBytes(base64);
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const float32 = new Float32Array(new ArrayBuffer(sampleCount * 4));
  for (let i = 0; i < sampleCount; i++) {
    float32[i] = view.getInt16(i * 2, true) / 32768;
  }
  return float32;
}

/**
 * Maps unexpected WebSocket close codes/reasons into a user-friendly diagnostic.
 * Returns null for clean user-initiated closures after session setup.
 */
export function extractWebSocketCloseDiagnostic(
  code: number,
  reason: string,
  wasReady: boolean
): string | null {
  const trimmedReason = (reason || '').trim();
  if (code === 1000 && wasReady) {
    return null;
  }
  if (code === 1009) {
    return 'Audio chunk exceeded server WebSocket limit (1009). Please reconnect and try again.';
  }
  if (code === 1008 || code === 4401) {
    return trimmedReason || 'Live voice session authorization failed. Please try again.';
  }
  if (code === 1011 || code === 1012) {
    return trimmedReason || 'Live voice backend disconnected (check GEMINI_API_KEY configuration).';
  }
  if (!wasReady) {
    return (
      trimmedReason ||
      `Live voice session closed before connecting (code ${code || 1006}). Try Record & Ask mode.`
    );
  }
  if (code !== 1000 && code !== 1005) {
    return trimmedReason || `Live voice connection interrupted (code ${code}).`;
  }
  return null;
}
