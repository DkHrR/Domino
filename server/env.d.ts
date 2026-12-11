export const PROJECT_ROOT: string;

export function scrubApiKey(text: string, configuredKey?: string): string;

export function parseEnvText(rawText: string): Record<string, string>;

export function getKeyWarning(apiKey: string): string | null;

export function loadEnvConfig(rootDir?: string): {
  envPath: string;
  fileExists: boolean;
  apiKey: string;
  model: string;
  port: string;
  hibpApiKey: string;
  hibpApiBaseUrl: string;
  warning: string | null;
};

export function sliceExistingNodeIdsForServer(existingNodeIds?: string[]): string[];

export function getAiDiagnosisLine(params: {
  ok?: boolean;
  httpStatus: number;
  errorStatus?: string;
  errorReason?: string;
  errorMessage?: string;
}): string;
