import { ServiceUnavailableException } from '@nestjs/common';
import { RunnerClient } from './runner.client';

describe('RunnerClient', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
    delete process.env.RUNNER_URL;
    delete process.env.RUNNER_SECRET;
  });

  it('fails closed when the runner is not configured', async () => {
    await expect(
      new RunnerClient().execute({
        submissionId: 'test',
        language: 'javascript',
        source: 'x',
        tests: [],
        limits: { cpuTimeMs: 100, memoryMb: 64, wallTimeMs: 1000, outputBytes: 1024 },
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('accepts only a complete five-measurement runner response', async () => {
    process.env.RUNNER_URL = 'http://runner';
    process.env.RUNNER_SECRET = 'secret';
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: 'passed',
        testsPassed: 2,
        totalTests: 2,
        cpuTimeMsMeasurements: [10, 11, 12, 13, 14],
      }),
    }) as jest.Mock;
    await expect(
      new RunnerClient().execute({
        submissionId: 'test',
        language: 'javascript',
        source: 'x',
        tests: [],
        limits: { cpuTimeMs: 100, memoryMb: 64, wallTimeMs: 1000, outputBytes: 1024 },
      }),
    ).resolves.toMatchObject({ status: 'passed', testsPassed: 2, totalTests: 2 });
  });
});
