export type RunnerLanguage = 'javascript' | 'python';

export type RunnerStatus =
  | 'passed'
  | 'failed'
  | 'timeout'
  | 'resource_limit'
  | 'output_limit'
  | 'runner_error';

export interface ExecutionLimits {
  cpuTimeMs: number;
  memoryMb: number;
  wallTimeMs: number;
  outputBytes: number;
}

export interface HiddenTest {
  input: string;
  expected: string;
}

export interface ExecutionRequestV1 {
  version: 1;
  submissionId: string;
  language: RunnerLanguage;
  source: string;
  hiddenTests: HiddenTest[];
  limits: ExecutionLimits;
}

export interface ExecutionResponseV1 {
  version: 1;
  status: RunnerStatus;
  testsPassed: number;
  totalTests: number;
  cpuTimeMs: [number, number, number, number, number];
}

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; errors: string[] };

export const LANGUAGES: readonly RunnerLanguage[];
export const STATUSES: readonly RunnerStatus[];
export const MAX_REQUEST_BYTES: number;
export const MAX_RESPONSE_BYTES: number;
export function validateExecutionRequest(
  value: unknown,
): ValidationResult<ExecutionRequestV1>;
export function validateExecutionResponse(
  value: unknown,
  request?: ExecutionRequestV1,
): ValidationResult<ExecutionResponseV1>;
