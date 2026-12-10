import { Injectable, ServiceUnavailableException } from '@nestjs/common';

export interface RunnerResult {
  status: 'passed' | 'failed';
  testsPassed: number;
  totalTests: number;
  cpuTimeMsMeasurements: number[];
}

@Injectable()
export class RunnerClient {
  async execute(request: {
    submissionId: string;
    language: string;
    source: string;
    tests: unknown[];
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
    const timeout = Number(process.env.RUNNER_TIMEOUT_MS ?? '10000');
    if (!Number.isInteger(timeout) || timeout < 100 || timeout > 120000) {
      throw new ServiceUnavailableException({
        code: 'RUNNER_UNAVAILABLE',
        message: 'The isolated challenge runner timeout is invalid.',
      });
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    let response: globalThis.Response;
    try {
      response = await fetch(`${url.replace(/\/$/, '')}/v1/executions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${secret}`,
        },
        body: JSON.stringify(request),
        signal: controller.signal,
      });
    } catch {
      throw new ServiceUnavailableException({
        code: 'RUNNER_UNAVAILABLE',
        message: 'The isolated challenge runner is unavailable.',
      });
    } finally {
      clearTimeout(timer);
    }
    if (!response.ok) {
      throw new ServiceUnavailableException({
        code: 'RUNNER_UNAVAILABLE',
        message: 'The isolated challenge runner returned an error.',
      });
    }
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new ServiceUnavailableException({
        code: 'RUNNER_INVALID_RESPONSE',
        message: 'The isolated challenge runner returned an invalid response.',
      });
    }
    if (
      typeof body !== 'object' ||
      body === null ||
      !('status' in body) ||
      !['passed', 'failed'].includes(String((body as { status?: unknown }).status)) ||
      !('testsPassed' in body) ||
      !('totalTests' in body) ||
      !('cpuTimeMsMeasurements' in body)
    ) {
      throw new ServiceUnavailableException({
        code: 'RUNNER_INVALID_RESPONSE',
        message: 'The isolated challenge runner returned an invalid response.',
      });
    }
    const value = body as {
      status: 'passed' | 'failed';
      testsPassed: number;
      totalTests: number;
      cpuTimeMsMeasurements: number[];
    };
    if (
      !Number.isInteger(value.testsPassed) ||
      value.testsPassed < 0 ||
      !Number.isInteger(value.totalTests) ||
      value.totalTests < 0 ||
      value.testsPassed > value.totalTests ||
      !Array.isArray(value.cpuTimeMsMeasurements) ||
      value.cpuTimeMsMeasurements.length !== 5 ||
      !value.cpuTimeMsMeasurements.every(
        (measurement) =>
          typeof measurement === 'number' &&
          Number.isFinite(measurement) &&
          measurement >= 0,
      )
    ) {
      throw new ServiceUnavailableException({
        code: 'RUNNER_INVALID_RESPONSE',
        message: 'The isolated challenge runner returned an invalid response.',
      });
    }
    return value;
  }
}
