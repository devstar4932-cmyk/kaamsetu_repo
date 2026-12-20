import test from 'node:test';
import assert from 'node:assert/strict';
import {
  downsampleFloat32,
  float32ToPcm16Base64,
  base64PcmToFloat32,
  extractWebSocketCloseDiagnostic,
} from './pcmAudio.ts';

test('downsampleFloat32 keeps samples unchanged when input rate equals 16000', () => {
  const input = new Float32Array([0.1, -0.2, 0.3, -0.4]);
  const out = downsampleFloat32(input, 16000, 16000);
  assert.strictEqual(out, input);
});

test('downsampleFloat32 cleanly downsamples 48kHz to 16kHz (3:1)', () => {
  // 6 samples at 48kHz -> 2 samples at 16kHz: avg([0.3, 0.3, 0.3])=0.3, avg([-0.6, -0.6, -0.6])=-0.6
  const input = new Float32Array([0.3, 0.3, 0.3, -0.6, -0.6, -0.6]);
  const out = downsampleFloat32(input, 48000, 16000);
  assert.equal(out.length, 2);
  assert.ok(Math.abs(out[0] - 0.3) < 1e-5);
  assert.ok(Math.abs(out[1] + 0.6) < 1e-5);
});

test('float32ToPcm16Base64 and base64PcmToFloat32 roundtrip within 16-bit precision', () => {
  const input = new Float32Array([-1, -0.5, 0, 0.5, 1]);
  const b64 = float32ToPcm16Base64(input);
  const decoded = base64PcmToFloat32(b64);
  assert.equal(decoded.length, input.length);
  for (let i = 0; i < input.length; i++) {
    assert.ok(Math.abs(decoded[i] - input[i]) < 0.001);
  }
});

test('extractWebSocketCloseDiagnostic flags premature or abnormal closes and ignores clean close', () => {
  assert.equal(extractWebSocketCloseDiagnostic(1000, '', true), null);
  assert.match(extractWebSocketCloseDiagnostic(1009, '', true) || '', /1009/);
  assert.match(extractWebSocketCloseDiagnostic(1006, '', false) || '', /closed before connecting/i);
  assert.equal(extractWebSocketCloseDiagnostic(1008, 'Invalid token', false), 'Invalid token');
});
