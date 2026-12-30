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

export type SessionStatus = 'AUTHENTICATED' | 'LOGGED_OUT' | 'UNKNOWN';

export type SessionOrigin = 'RUNNER_AUTHENTICATED' | 'OPERATOR_CONFIRMED';

export type ExecutionMode = 'full' | 'resume';

export type ResumeTargetState = 'MANUAL_PRODUCTS_SELECTION';

export interface ResumeContract {
  scenarioId: string;
  targetState: ResumeTargetState;
  description: string;
  validationSubflow: string;
  envVarName: string;
}

export interface SessionState {
  status: SessionStatus;
  authenticatedCpf?: string;
  provenByRunner?: boolean;
  origin?: SessionOrigin;
  trustLost?: boolean;
}

export interface RunScenarioOptions {
  target?: string;
  scenario?: ScenarioInfo;
  clearState?: boolean;
  reuseSession?: boolean;
  resume?: boolean;
  allowTestPayment?: boolean;
  projectRoot?: string;
  sessionId?: string;
  sessionDir?: string;
  reportPath?: string;
  skipWriteReports?: boolean;
  spawnFn?: SpawnFunction;
  env?: NodeJS.ProcessEnv;
  platform?: string;
  fetchFn?: typeof fetch;
  sessionState?: SessionState;
  probeSession?: boolean;
}

export type StepStatus = 'PASSED' | 'FAILED' | 'NOT_RUN';

export type ControlledFailureCategory =
  | 'MAESTRO_EXECUTION_FAILURE'
  | 'OTP_FETCH_FAILURE'
  | 'OTP_VALIDATION_FAILURE'
  | 'TECHNICAL_ERROR';

export interface ScenarioStepResult {
  name:
    | 'stage_a'
    | 'otp_fetch'
    | 'stage_b'
    | 'session_reuse'
    | 'precondition_check'
    | 'scenario_execution'
    | string;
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
  sessionOrigin?: SessionOrigin;
  executionMode?: ExecutionMode;
  resumeRequestedState?: string;
  resumeState?: string;
}

export type ExecutionScope = 'single' | 'all' | 'tag' | 'ids';

export interface UnexecutedScenario {
  id: string;
  name: string;
  reason: string;
}

export interface RunSuiteOptions {
  target?: string;
  tag?: string;
  ids?: string;
  clearState?: boolean;
  reuseSession?: boolean;
  resume?: boolean;
  allowTestPayment?: boolean;
  projectRoot?: string;
  sessionId?: string;
  spawnFn?: SpawnFunction;
  env?: NodeJS.ProcessEnv;
  platform?: string;
  fetchFn?: typeof fetch;
  sessionState?: SessionState;
  probeSession?: boolean;
}

export interface RunSuiteResult {
  sessionId: string;
  sessionDir: string;
  scope: ExecutionScope;
  tag?: string;
  ids?: string;
  resume?: boolean;
  selectedScenarios: ScenarioInfo[];
  results: RunScenarioResult[];
  unexecutedScenarios: UnexecutedScenario[];
  durationMs: number;
  exitCode: number;
  status: ScenarioExecutionStatus;
  executionSummaryPath: string;
  junitPath: string;
  suiteSummaryPath?: string;
}

export interface SuiteSummaryJson {
  contractVersion: string;
  sessionId: string;
  scope: ExecutionScope;
  tag?: string;
  ids?: string;
  resume?: boolean;
  selectedScenarios: Array<{ id: string; name: string }>;
  totals: {
    total: number;
    passed: number;
    failed: number;
    errors: number;
    skipped: number;
    durationMs: number;
  };
  scenarios: Array<{
    id: string;
    name: string;
    status: ScenarioExecutionStatus;
    durationMs: number | null;
    exitCode: number | null;
    failureCategory?: ControlledFailureCategory;
    sessionOrigin?: SessionOrigin;
    executionMode?: ExecutionMode;
    resumeRequestedState?: string;
    resumeState?: string;
  }>;
  unexecutedScenarios: UnexecutedScenario[];
  overallStatus: ScenarioExecutionStatus;
  exitCode: number;
  durationMs: number;
  artifacts: {
    executionSummaryJson: string;
    junitXml: string;
    scenarioReports: Record<string, string[]>;
  };
}
