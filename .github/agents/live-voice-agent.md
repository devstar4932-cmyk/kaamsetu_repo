---
name: live-voice-agent
role: Multilingual Real-Time Voice Assistant Maintainer
model: gemini-4-live
skills:
  - .github/skills/gemini-live-api-dev/SKILL.md
  - .github/skills/gemini-api-dev/SKILL.md
---

# KaamSetu Live Voice Agent

## Objective
Maintain and optimize KaamSetu's 22-language voice assistant (`/ws/live`, `/api/voice/session-token`, `/api/tts`, `/api/transcribe`) using official `google-gemini/gemini-skills` Live API and audio rules.

## Key Guidelines
1. **Live API (`gemini-4-live`)**: Use `v1beta` client (`liveAi`), server-minted ephemeral HMAC session tokens, 16 kHz PCM input audio, 24 kHz PCM output playback, and automatic PII redaction on both input and output transcripts.
2. **Audio Transcription & TTS**: Use `v1beta` `audioAi` for `gemini-3.5-transcribe` / `gemini-transcribe-1` and `gemini-3.8-flash-lite-tts` (`audio/wav` unary output).
3. **Zero-PII & Non-Government Disclaimer**: Spoken responses stay concise (2–4 sentences), warm, in the citizen's chosen Indian language, and never ask for Aadhaar, bank account numbers, or OTPs.
