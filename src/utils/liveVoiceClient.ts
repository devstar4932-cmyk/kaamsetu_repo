import { apiUrl, wsUrl } from './apiBase';
import {
  base64PcmToFloat32,
  downsampleFloat32,
  extractWebSocketCloseDiagnostic,
  float32ToPcm16Base64,
} from './pcmAudio';

export interface LiveVoiceCallbacks {
  onReady: () => void;
  onInputTranscript: (chunk: string) => void;
  onOutputTranscript: (chunk: string) => void;
  onError: (message: string) => void;
  onClose: () => void;
}

export interface LiveVoiceHandle {
  disconnect: () => void;
}

function createAudioContextWithFallback(preferredRate: number): AudioContext {
  try {
    return new AudioContext({ sampleRate: preferredRate });
  } catch {
    return new AudioContext();
  }
}

async function safeResumeAudioContext(ctx: AudioContext): Promise<void> {
  if (ctx.state === 'suspended') {
    await Promise.race([
      ctx.resume().catch(() => {}),
      new Promise<void>((resolve) => window.setTimeout(resolve, 400)),
    ]);
  }
}

/**
 * Starts a real-time bidirectional Gemini Live Voice session:
 * 1. Pre-warms Web Audio contexts within the click gesture
 * 2. Mints an ephemeral signed session token from POST /api/voice/session-token
 * 3. Captures WebRTC microphone audio and resamples to 16kHz PCM
 * 4. Streams bidirectionally over /ws/live?token=... after upstream setupComplete
 *    and schedules gapless 24kHz PCM playback
 */
export async function connectLiveVoiceSession(
  params: {
    schemeName: string;
    schemePortal: string;
    languageName: string;
    checklistSummary: string;
  },
  callbacks: LiveVoiceCallbacks
): Promise<LiveVoiceHandle> {
  // Create AudioContexts synchronously inside the user gesture before async awaits
  let inputAudioCtx = createAudioContextWithFallback(16000);
  const outputAudioCtx = createAudioContextWithFallback(24000);
  void safeResumeAudioContext(inputAudioCtx);
  void safeResumeAudioContext(outputAudioCtx);

  let stream: MediaStream;
  let tokenData: { token?: string; wsPath?: string; error?: string };

  try {
    const tokenRes = await fetch(apiUrl('/api/voice/session-token'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    tokenData = (await tokenRes.json()) as {
      token?: string;
      wsPath?: string;
      error?: string;
    };
    if (!tokenRes.ok || !tokenData.token) {
      throw new Error(tokenData.error || 'Unable to mint live voice session token.');
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone access is not supported in this browser context.');
    }

    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
  } catch (err) {
    void inputAudioCtx.close().catch(() => {});
    void outputAudioCtx.close().catch(() => {});
    throw err;
  }

  let source: MediaStreamAudioSourceNode;
  try {
    source = inputAudioCtx.createMediaStreamSource(stream);
  } catch {
    // Some browsers reject connecting a 48kHz hardware MediaStream into a 16kHz AudioContext.
    // Re-open inputAudioCtx at the hardware default rate and downsample cleanly to 16kHz.
    void inputAudioCtx.close().catch(() => {});
    inputAudioCtx = new AudioContext();
    await safeResumeAudioContext(inputAudioCtx);
    source = inputAudioCtx.createMediaStreamSource(stream);
  }

  await safeResumeAudioContext(inputAudioCtx);
  await safeResumeAudioContext(outputAudioCtx);

  // 2048 samples (~128ms @ 16kHz) keeps each Base64 WS frame ~5.5 KB for low latency
  // and high proxy compatibility.
  const processor = inputAudioCtx.createScriptProcessor(2048, 1, 1);
  const muteGain = inputAudioCtx.createGain();
  muteGain.gain.value = 0;

  const liveWsUrl = wsUrl(
    `${tokenData.wsPath || '/ws/live'}?token=${encodeURIComponent(tokenData.token)}`
  );
  const ws = new WebSocket(liveWsUrl);

  let nextStartTime = 0;
  let activeSources: AudioBufferSourceNode[] = [];
  let closed = false;
  let manualDisconnect = false;
  let isUpstreamReady = false;
  let errorReported = false;
  let handshakeTimer: number | null = window.setTimeout(() => {
    if (!closed && !isUpstreamReady) {
      errorReported = true;
      callbacks.onError(
        'Live voice handshake timed out. Check GEMINI_API_KEY or try Record & Ask mode.'
      );
      cleanup();
    }
  }, 15000);

  const clearHandshakeTimer = () => {
    if (handshakeTimer !== null) {
      window.clearTimeout(handshakeTimer);
      handshakeTimer = null;
    }
  };

  const stopPlaybackQueue = () => {
    for (const node of activeSources) {
      try {
        node.stop();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    activeSources = [];
    nextStartTime = outputAudioCtx.currentTime;
  };

  const cleanup = () => {
    if (closed) return;
    closed = true;
    clearHandshakeTimer();
    stopPlaybackQueue();
    try {
      processor.onaudioprocess = null;
      processor.disconnect();
      muteGain.disconnect();
      source.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    stream.getTracks().forEach((t) => t.stop());
    void inputAudioCtx.close().catch(() => {});
    void outputAudioCtx.close().catch(() => {});
    if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
      try {
        ws.close(1000, manualDisconnect ? 'Client disconnected' : 'Session ended');
      } catch {
        // Ignore close errors
      }
    }
    callbacks.onClose();
  };

  const startMicCapture = () => {
    if (closed) return;
    source.connect(processor);
    processor.connect(muteGain);
    muteGain.connect(inputAudioCtx.destination);
    processor.onaudioprocess = (event) => {
      if (closed || !isUpstreamReady || ws.readyState !== WebSocket.OPEN) return;
      const rawSamples = event.inputBuffer.getChannelData(0);
      const resampled = downsampleFloat32(rawSamples, inputAudioCtx.sampleRate, 16000);
      ws.send(JSON.stringify({ audio: float32ToPcm16Base64(resampled) }));
    };
  };

  ws.onmessage = (event) => {
    try {
      const msg = JSON.parse(String(event.data)) as {
        type?: string;
        ready?: boolean;
        audio?: string;
        data?: string;
        text?: string;
        message?: string;
        inputTranscript?: string;
        outputTranscript?: string;
        interrupted?: boolean;
        error?: string;
      };
      if ((msg.ready || msg.type === 'ready') && !isUpstreamReady) {
        isUpstreamReady = true;
        clearHandshakeTimer();
        void safeResumeAudioContext(inputAudioCtx).then(startMicCapture);
        callbacks.onReady();
      }
      if (msg.error || msg.type === 'error') {
        const errMsg = msg.error || msg.message || 'Live voice error';
        errorReported = true;
        callbacks.onError(errMsg);
        if (!isUpstreamReady) {
          cleanup();
        }
        return;
      }
      const inText =
        msg.inputTranscript || (msg.type === 'input_transcript' ? msg.text : undefined);
      if (inText) {
        callbacks.onInputTranscript(inText);
      }
      const outText =
        msg.outputTranscript || (msg.type === 'output_transcript' ? msg.text : undefined);
      if (outText) {
        callbacks.onOutputTranscript(outText);
      }
      if (msg.interrupted || msg.type === 'interrupted') {
        stopPlaybackQueue();
      }
      const audioChunk = msg.audio || (msg.type === 'audio' ? msg.data : undefined);
      if (audioChunk) {
        if (outputAudioCtx.state === 'suspended') {
          void outputAudioCtx.resume().catch(() => {});
        }
        const pcm = base64PcmToFloat32(audioChunk);
        const audioBuffer = outputAudioCtx.createBuffer(1, pcm.length, 24000);
        audioBuffer.copyToChannel(pcm, 0);
        const bufSource = outputAudioCtx.createBufferSource();
        bufSource.buffer = audioBuffer;
        bufSource.connect(outputAudioCtx.destination);

        const now = outputAudioCtx.currentTime;
        const startAt = Math.max(now, nextStartTime);
        bufSource.start(startAt);
        nextStartTime = startAt + audioBuffer.duration;
        activeSources.push(bufSource);
        bufSource.onended = () => {
          activeSources = activeSources.filter((s) => s !== bufSource);
        };
      }
    } catch {
      // Ignore malformed frame
    }
  };

  ws.onerror = () => {
    if (!manualDisconnect && !errorReported) {
      errorReported = true;
      callbacks.onError(
        'Live voice WebSocket connection failed. Check backend/GEMINI_API_KEY or use Record & Ask mode.'
      );
    }
    cleanup();
  };

  ws.onclose = (event) => {
    if (!manualDisconnect && !errorReported) {
      const diag = extractWebSocketCloseDiagnostic(event.code, event.reason, isUpstreamReady);
      if (diag) {
        errorReported = true;
        callbacks.onError(diag);
      }
    }
    cleanup();
  };

  return {
    disconnect: () => {
      manualDisconnect = true;
      cleanup();
    },
  };
}
