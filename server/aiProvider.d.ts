export const DEFAULT_NVIDIA_BASE_URL: string;
export const DEFAULT_NVIDIA_MODEL: string;
export const DEFAULT_AI_DAILY_LIMIT: number;
export const AI_PER_MINUTE_LIMIT: number;
export const AI_TIMEOUT_MS: number;
export const AI_BUSY_MESSAGE: string;
export const AI_UNAVAILABLE_MESSAGE: string;

export interface NvidiaConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  dailyLimit: number;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatCompletionResult {
  ok: boolean;
  status: number;
  available: boolean;
  model: string;
  content?: string;
  error?: string;
}

export function getNvidiaConfig(env?: Record<string, string | undefined>): NvidiaConfig;

export function buildDraftAppMessages(params: {
  appName: string;
  existingNodeIds: string[];
}): ChatMessage[];

export function buildExplainMessages(params: {
  attackType: string;
  accountsFallen: number;
  accountsTotal: number;
  accountsPartial: number;
  exposedAppNames: string[];
  topFixNames: string[];
  language: 'en' | 'hi' | 'mr';
}): ChatMessage[];

export function createAiProvider(options?: {
  fetchImpl?: (url: string, init: RequestInit) => Promise<Response>;
  getEnv?: () => Record<string, string | undefined>;
  now?: () => number;
  logger?: { warn: (msg: string) => void };
  perMinuteLimit?: number;
  timeoutMs?: number;
}): {
  getConfig: () => NvidiaConfig;
  isConfigured: (offline?: boolean) => boolean;
  chatCompletion: (params: {
    messages: ChatMessage[];
    maxTokens?: number;
    offline?: boolean;
  }) => Promise<ChatCompletionResult>;
};
