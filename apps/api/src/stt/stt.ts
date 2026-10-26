import { sttConfig } from './config.js';
import { geminiSttProvider } from './gemini-provider.js';
import { fakeSttProvider, type SttProvider } from './provider.js';
import { createAudioTempStore, type AudioTempStore } from './temp-store.js';

export type Stt = { provider: SttProvider; config: ReturnType<typeof sttConfig>; tempStore: AudioTempStore };

export function createStt(env: NodeJS.ProcessEnv = process.env, tempStore: AudioTempStore = createAudioTempStore()): Stt {
  const config = sttConfig(env);
  return { config, tempStore, provider: config.provider === 'gemini' ? geminiSttProvider(config) : fakeSttProvider };
}
