import { apiUrl } from './apiBase';

export interface ActiveAudioRecording {
  stop: () => Promise<Blob>;
  cancel: () => void;
}

export function isMediaRecorderSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined'
  );
}

function pickBestAudioMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return undefined;
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  return candidates.find((mime) => MediaRecorder.isTypeSupported(mime));
}

export async function startAudioRecording(): Promise<ActiveAudioRecording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mimeType = pickBestAudioMimeType();
  const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
  const chunks: BlobPart[] = [];

  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) {
      chunks.push(event.data);
    }
  };

  const cleanupTracks = () => {
    stream.getTracks().forEach((track) => track.stop());
  };

  recorder.start(250);

  return {
    stop: () =>
      new Promise<Blob>((resolve, reject) => {
        if (recorder.state === 'inactive') {
          cleanupTracks();
          resolve(new Blob(chunks, { type: recorder.mimeType || mimeType || 'audio/webm' }));
          return;
        }
        recorder.onstop = () => {
          cleanupTracks();
          const finalType = recorder.mimeType || mimeType || 'audio/webm';
          resolve(new Blob(chunks, { type: finalType }));
        };
        recorder.onerror = () => {
          cleanupTracks();
          reject(new Error('Audio recording failed.'));
        };
        recorder.stop();
      }),
    cancel: () => {
      try {
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
      } catch {
        // Ignore stop errors during cancel
      }
      cleanupTracks();
    },
  };
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

export async function transcribeAudioBlob(
  blob: Blob,
  languageName: string
): Promise<{ transcript: string; privacyWarning?: string | null }> {
  const audioBase64 = await blobToBase64(blob);
  const mimeType = (blob.type || 'audio/webm').split(';')[0].trim();

  const res = await fetch(apiUrl('/api/transcribe'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      audioBase64,
      mimeType,
      languageName,
    }),
  });

  const data = (await res.json()) as {
    transcript?: string;
    privacyWarning?: string | null;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Could not transcribe recording.');
  }

  return {
    transcript: data.transcript || '',
    privacyWarning: data.privacyWarning ?? null,
  };
}
