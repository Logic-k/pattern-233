/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare module "*.css"

interface SttTranscribeArgs {
  apiKey: string
  audioBase64: string
  mimeType: string
  language?: string | undefined
  model?: string | undefined
}

interface TtsSynthesizeArgs {
  apiKey: string
  text: string
  model?: string | undefined
  voice?: string | undefined
}

interface TtsSynthesizeResult {
  base64: string
  mimeType: string
  cached: boolean
}

interface Window {
  /** Safari/legacy-Chromium prefixed AudioContext, used by lib/sfx.ts. */
  webkitAudioContext?: typeof AudioContext
  api?: {
    store: {
      getAll: () => Promise<Record<string, unknown>>
      set: (key: string, value: unknown) => Promise<boolean>
      backup: () => Promise<boolean>
    }
    stt?: {
      transcribe: (args: SttTranscribeArgs) => Promise<string>
    }
    tts?: {
      synthesize: (args: TtsSynthesizeArgs) => Promise<TtsSynthesizeResult>
    }
  }
}
