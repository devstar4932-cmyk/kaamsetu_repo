import { getLanguageOption } from '../data/languages';
import { apiUrl } from './apiBase';

let activeAudio: HTMLAudioElement | null = null;
let activeAbort: AbortController | null = null;

function speakWithBrowserFallback(
  text: string,
  langCode: string,
  onEnd?: () => void
): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    onEnd?.();
    return false;
  }
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const langOpt = getLanguageOption(langCode);
    utterance.lang = langOpt.bcp47;
    utterance.rate = 0.96;
    utterance.onend = () => onEnd?.();
    utterance.onerror = () => onEnd?.();
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    onEnd?.();
    return false;
  }
}

export function stopSpeaking(): void {
  if (activeAbort) {
    activeAbort.abort();
    activeAbort = null;
  }
  if (activeAudio) {
    activeAudio.pause();
    activeAudio.currentTime = 0;
    activeAudio = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore speech cancellation errors
    }
  }
}

/**
 * Plays natural multilingual read-aloud via server-side Gemini 3.8 TTS (/api/tts),
 * gracefully falling back to the browser's built-in Web Speech synthesis if unavailable.
 */
export function speakText(
  text: string,
  langCode: string,
  onEnd?: () => void,
  onLoadingChange?: (loading: boolean) => void
): boolean {
  stopSpeaking();
  const cleanText = text.trim().slice(0, 1200);
  if (!cleanText) {
    onEnd?.();
    return false;
  }

  const controller = new AbortController();
  activeAbort = controller;
  const langOpt = getLanguageOption(langCode);

  onLoadingChange?.(true);

  fetch(apiUrl('/api/tts'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: cleanText,
      language: langOpt.bcp47,
    }),
    signal: controller.signal,
  })
    .then(async (res) => {
      if (!res.ok) {
        throw new Error('TTS unavailable');
      }
      const data = (await res.json()) as { audioBase64?: string; mimeType?: string };
      if (!data.audioBase64 || controller.signal.aborted) {
        throw new Error('Empty audio response');
      }
      const audio = new Audio(`data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`);
      activeAudio = audio;
      onLoadingChange?.(false);
      audio.onended = () => {
        if (activeAudio === audio) activeAudio = null;
        onEnd?.();
      };
      audio.onerror = () => {
        if (activeAudio === audio) activeAudio = null;
        speakWithBrowserFallback(cleanText, langCode, onEnd);
      };
      await audio.play();
    })
    .catch(() => {
      if (controller.signal.aborted) {
        onLoadingChange?.(false);
        return;
      }
      onLoadingChange?.(false);
      speakWithBrowserFallback(cleanText, langCode, onEnd);
    });

  return true;
}
