import { ttsConfig } from './config.js';
import { geminiTtsProvider } from './gemini-provider.js';
import { fakeTtsProvider, type TtsProvider } from './provider.js';
import { createSpeechStore, type SpeechStore } from './storage.js';

export type Tts = { provider: TtsProvider; config: ReturnType<typeof ttsConfig>; store: SpeechStore };

export function createTts(env: NodeJS.ProcessEnv = process.env, store?: SpeechStore): Tts {
  const config = ttsConfig(env);
  return {
    config,
    store: store ?? createSpeechStore(undefined, config.retentionHours * 60 * 60 * 1000),
    provider: config.provider === 'gemini' ? geminiTtsProvider(config) : fakeTtsProvider,
  };
}
