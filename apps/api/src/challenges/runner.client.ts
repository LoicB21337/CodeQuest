import { Injectable, ServiceUnavailableException } from '@nestjs/common';

export interface RunnerResult {
  status:
    | 'passed'
    | 'failed'
    | 'timeout'
    | 'resource_limit'
    | 'output_limit'
    | 'runner_error';
  testsPassed: number;
  totalTests: number;
  cpuTimeMs: number[];
}

@Injectable()
export class RunnerClient {
  async execute(request: {
    submissionId: string;
    language: string;
    source: string;
    hiddenTests: Array<{ input: string; expected: string }>;
    limits: {
      cpuTimeMs: number;
      memoryMb: number;
      wallTimeMs: number;
      outputBytes: number;
    };
  }): Promise<RunnerResult> {
    const url = process.env.RUNNER_URL;
    const secret = process.env.RUNNER_SECRET;
    if (!url || !secret) {
      throw new ServiceUnavailableException({
        code: 'RUNNER_UNAVAILABLE',
        message: 'The isolated challenge runner is not configured.',
      });
    }
    let runnerUrl: URL;
    try {
      runnerUrl = new URL(url);
    } catch {
      throw new ServiceUnavailableException({
        code: 'RUNNER_UNAVAILABLE',
        message: 'The isolated challenge runner URL is invalid.',
      });
    }
    const isLocalHttp =
      runnerUrl.protocol === 'http:' &&
      process.env.NODE_ENV !== 'production' &&
      (runnerUrl.hostname === 'localhost' ||
        runnerUrl.hostname === '127.0.0.1' ||
        runnerUrl.hostname === '::1');
    if (
      !['https:', 'http:'].includes(runnerUrl.protocol) ||
      (runnerUrl.protocol === 'http:' && !isLocalHttp) ||
      runnerUrl.username ||
      runnerUrl.password ||
      runnerUrl.search ||
      runnerUrl.hash
    ) {
      throw new ServiceUnavailableException({
        code: 'RUNNER_UNAVAILABLE',
        message: 'The isolated challenge runner URL is invalid.',
      });
    }
    if (!/^https?:$/.test(runnerUrl.protocol)) {
      throw new ServiceUnavailableException({
        code: 'RUNNER_UNAVAILABLE',
        message: 'The isolated challenge runner URL is invalid.',
      });
    }
    const timeout = Number(process.env.RUNNER_TIMEOUT_MS ?? '10000');
    if (!Number.isInteger(timeout) || timeout < 100 || timeout > 120000) {
      throw new ServiceUnavailableException({
        code: 'RUNNER_UNAVAILABLE',
        message: 'The isolated challenge runner timeout is invalid.',
      });
    }
    const invalidRequest = this.validateRequest(request);
    if (invalidRequest) {
      throw new ServiceUnavailableException({
        code: 'RUNNER_INVALID_REQUEST',
        message: 'The request for the isolated challenge runner is invalid.',
      });
    }

    const requestBody = {
      version: 1,
      submissionId: request.submissionId,
      language: request.language,
      source: request.source,
      hiddenTests: request.hiddenTests,
      limits: request.limits,
    };
    if (Buffer.byteLength(JSON.stringify(requestBody), 'utf8') > 1048576) {
      throw new ServiceUnavailableException({
        code: 'RUNNER_INVALID_REQUEST',
        message: 'The request for the isolated challenge runner is too large.',
      });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    let rawText: string;
    try {
      const response = await fetch(
        `${runnerUrl.toString().replace(/\/$/, '')}/v1/executions`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${secret}`,
          },
          body: JSON.stringify(requestBody),
          signal: controller.signal,
          redirect: 'error',
        },
      );
      if (!response.ok) {
        throw new ServiceUnavailableException({
          code: 'RUNNER_UNAVAILABLE',
          message: 'The isolated challenge runner returned an error.',
        });
      }
      rawText = await this.readResponseText(response);
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      throw new ServiceUnavailableException({
        code: 'RUNNER_UNAVAILABLE',
        message: 'The isolated challenge runner is unavailable.',
      });
    } finally {
      clearTimeout(timer);
    }

    if (Buffer.byteLength(rawText, 'utf8') > 4096) {
      throw new ServiceUnavailableException({
        code: 'RUNNER_INVALID_RESPONSE',
        message: 'The isolated challenge runner response is too large.',
      });
    }
    let body: unknown;
    try {
      body = JSON.parse(rawText);
    } catch {
      throw new ServiceUnavailableException({
        code: 'RUNNER_INVALID_RESPONSE',
        message: 'The isolated challenge runner returned an invalid response.',
      });
    }
    if (
      !this.isRecord(body) ||
      !this.hasExactKeys(body, [
        'version',
        'status',
        'testsPassed',
        'totalTests',
        'cpuTimeMs',
      ])
    ) {
      throw new ServiceUnavailableException({
        code: 'RUNNER_INVALID_RESPONSE',
        message: 'The isolated challenge runner returned an invalid response.',
      });
    }
    const value = body as {
      version: number;
      status: RunnerResult['status'];
      testsPassed: number;
      totalTests: number;
      cpuTimeMs: number[];
    };
    if (
      value.version !== 1 ||
      ![
        'passed',
        'failed',
        'timeout',
        'resource_limit',
        'output_limit',
        'runner_error',
      ].includes(value.status) ||
      !Number.isInteger(value.totalTests) ||
      value.totalTests !== request.hiddenTests.length ||
      value.totalTests < 1 ||
      !Number.isInteger(value.testsPassed) ||
      value.testsPassed < 0 ||
      value.testsPassed > value.totalTests ||
      (value.status === 'passed' && value.testsPassed !== value.totalTests) ||
      (value.status === 'failed' && value.testsPassed === value.totalTests) ||
      !Array.isArray(value.cpuTimeMs) ||
      value.cpuTimeMs.length !== 5 ||
      !value.cpuTimeMs.every(
        (measurement) =>
          Number.isInteger(measurement) &&
          measurement >= 0 &&
          measurement <= request.limits.cpuTimeMs,
      )
    ) {
      throw new ServiceUnavailableException({
        code: 'RUNNER_INVALID_RESPONSE',
        message: 'The isolated challenge runner returned an invalid response.',
      });
    }
    return value;
  }

  private validateRequest(request: {
    submissionId: string;
    language: string;
    source: string;
    hiddenTests: Array<{ input: string; expected: string }>;
    limits: {
      cpuTimeMs: number;
      memoryMb: number;
      wallTimeMs: number;
      outputBytes: number;
    };
  }): boolean {
    if (
      !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(request.submissionId) ||
      !['javascript', 'python'].includes(request.language) ||
      typeof request.source !== 'string' ||
      request.source.length === 0 ||
      Buffer.byteLength(request.source, 'utf8') > 262144 ||
      !Array.isArray(request.hiddenTests) ||
      request.hiddenTests.length < 1 ||
      request.hiddenTests.length > 100
    ) {
      return true;
    }
    let testBytes = 0;
    for (const testCase of request.hiddenTests) {
      if (
        !this.isRecord(testCase) ||
        !this.hasExactKeys(testCase, ['input', 'expected']) ||
        typeof testCase.input !== 'string' ||
        typeof testCase.expected !== 'string'
      ) {
        return true;
      }
      const inputBytes = Buffer.byteLength(testCase.input, 'utf8');
      const expectedBytes = Buffer.byteLength(testCase.expected, 'utf8');
      if (inputBytes > 65536 || expectedBytes > 65536) return true;
      testBytes += inputBytes + expectedBytes;
    }
    if (testBytes > 524288) return true;
    const limits = request.limits;
    return !(
      Number.isInteger(limits.cpuTimeMs) &&
      limits.cpuTimeMs >= 1 &&
      limits.cpuTimeMs <= 10000 &&
      Number.isInteger(limits.memoryMb) &&
      limits.memoryMb >= 16 &&
      limits.memoryMb <= 512 &&
      Number.isInteger(limits.wallTimeMs) &&
      limits.wallTimeMs >= 1 &&
      limits.wallTimeMs <= 30000 &&
      Number.isInteger(limits.outputBytes) &&
      limits.outputBytes >= 1 &&
      limits.outputBytes <= 1048576
    );
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  private async readResponseText(response: Response): Promise<string> {
    const reader = response.body?.getReader();
    if (!reader) {
      throw new ServiceUnavailableException({
        code: 'RUNNER_INVALID_RESPONSE',
        message: 'The isolated challenge runner returned an invalid response.',
      });
    }

    const chunks: Buffer[] = [];
    let totalBytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        totalBytes += value.byteLength;
        if (totalBytes > 4096) {
          await reader.cancel();
          throw new ServiceUnavailableException({
            code: 'RUNNER_INVALID_RESPONSE',
            message: 'The isolated challenge runner response is too large.',
          });
        }
        chunks.push(Buffer.from(value));
      }
    } finally {
      reader.releaseLock();
    }

    return new TextDecoder('utf-8', { fatal: true }).decode(
      Buffer.concat(chunks, totalBytes),
    );
  }

  private hasExactKeys(
    value: Record<string, unknown>,
    expected: string[],
  ): boolean {
    const keys = Object.keys(value);
    return (
      keys.length === expected.length &&
      keys.every((key) => expected.includes(key))
    );
  }
}
