/**
 * runner/types.mts
 * Definições de tipos e interfaces do runner de testes Maestro.
 */

import type { SpawnOptions, ChildProcess } from 'node:child_process';

export interface ScenarioInfo {
  id: string;
  name: string;
  fileName: string;
  filePath: string;
}

export interface PreflightResult {
  needsCpf: boolean;
  needsPassword: boolean;
  needsInvalidSmsCode: boolean;
  needsOtpApi?: boolean;
  extraArgs: string[];
  childEnv: Record<string, string>;
}

export interface MaestroCommand {
  executable: string;
  args: string[];
  options: SpawnOptions;
}

export type SpawnFunction = (
  command: string,
  args: ReadonlyArray<string>,
  options: SpawnOptions
) => ChildProcess;

export interface RunScenarioOptions {
  target?: string;
  clearState?: boolean;
  projectRoot?: string;
  sessionId?: string;
  spawnFn?: SpawnFunction;
  env?: NodeJS.ProcessEnv;
  platform?: string;
  fetchFn?: typeof fetch;
}

export type StepStatus = 'PASSED' | 'FAILED' | 'NOT_RUN';

export type ControlledFailureCategory =
  | 'MAESTRO_EXECUTION_FAILURE'
  | 'OTP_FETCH_FAILURE'
  | 'OTP_VALIDATION_FAILURE'
  | 'TECHNICAL_ERROR';

export interface ScenarioStepResult {
  name: 'stage_a' | 'otp_fetch' | 'stage_b' | string;
  description: string;
  status: StepStatus;
  exitCode?: number | null;
  failureCategory?: ControlledFailureCategory;
}

export type ScenarioExecutionStatus = 'PASS' | 'FAIL' | 'ERROR';

export interface RunScenarioResult {
  scenario: ScenarioInfo;
  sessionId: string;
  reportPath: string;
  stageAReportPath?: string;
  stageBReportPath?: string;
  sessionDir: string;
  durationMs: number;
  exitCode: number;
  status?: ScenarioExecutionStatus;
  steps?: ScenarioStepResult[];
  failureCategory?: ControlledFailureCategory;
}
