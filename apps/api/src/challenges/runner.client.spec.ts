import { ServiceUnavailableException } from '@nestjs/common';
import { RunnerClient } from './runner.client';

describe('RunnerClient', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
    delete process.env.RUNNER_URL;
    delete process.env.RUNNER_SECRET;
    delete process.env.NODE_ENV;
  });

  it('fails closed when the runner is not configured', async () => {
    await expect(
      new RunnerClient().execute({
        submissionId: 'test',
        language: 'javascript',
        source: 'x',
        hiddenTests: [{ input: '[]', expected: '[]' }],
        limits: {
          cpuTimeMs: 100,
          memoryMb: 64,
          wallTimeMs: 1000,
          outputBytes: 1024,
        },
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('accepts only a complete five-measurement runner response', async () => {
    process.env.RUNNER_URL = 'http://localhost';
    process.env.RUNNER_SECRET = 'secret';
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      body: new Response(
        JSON.stringify({
          version: 1,
          status: 'passed',
          testsPassed: 1,
          totalTests: 1,
          cpuTimeMs: [10, 11, 12, 13, 14],
        }),
      ).body,
    }) as jest.Mock;
    await expect(
      new RunnerClient().execute({
        submissionId: 'test',
        language: 'javascript',
        source: 'x',
        hiddenTests: [{ input: '[]', expected: '[]' }],
        limits: {
          cpuTimeMs: 100,
          memoryMb: 64,
          wallTimeMs: 1000,
          outputBytes: 1024,
        },
      }),
    ).resolves.toMatchObject({
      status: 'passed',
      testsPassed: 1,
      totalTests: 1,
    });
    expect(global.fetch).toHaveBeenCalledWith(
      'http://localhost/v1/executions',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          version: 1,
          submissionId: 'test',
          language: 'javascript',
          source: 'x',
          hiddenTests: [{ input: '[]', expected: '[]' }],
          limits: {
            cpuTimeMs: 100,
            memoryMb: 64,
            wallTimeMs: 1000,
            outputBytes: 1024,
          },
        }),
      }),
    );
  });

  it('rejects unsafe runner URLs and requests redirects to fail', async () => {
    process.env.NODE_ENV = 'production';
    process.env.RUNNER_SECRET = 'secret';
    process.env.RUNNER_URL = 'http://runner.example';
    await expect(
      new RunnerClient().execute({
        submissionId: 'test',
        language: 'javascript',
        source: 'x',
        hiddenTests: [{ input: '[]', expected: '[]' }],
        limits: {
          cpuTimeMs: 100,
          memoryMb: 64,
          wallTimeMs: 1000,
          outputBytes: 1024,
        },
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);

    process.env.RUNNER_URL = 'https://runner.example';
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      body: new Response(
        JSON.stringify({
          version: 1,
          status: 'passed',
          testsPassed: 1,
          totalTests: 1,
          cpuTimeMs: [10, 11, 12, 13, 14],
        }),
      ).body,
    }) as jest.Mock;
    await new RunnerClient().execute({
      submissionId: 'test',
      language: 'javascript',
      source: 'x',
      hiddenTests: [{ input: '[]', expected: '[]' }],
      limits: {
        cpuTimeMs: 100,
        memoryMb: 64,
        wallTimeMs: 1000,
        outputBytes: 1024,
      },
    });
    expect(global.fetch).toHaveBeenCalledWith(
      'https://runner.example/v1/executions',
      expect.objectContaining({ redirect: 'error' }),
    );
  });

  it('rejects oversized response bodies while streaming', async () => {
    process.env.RUNNER_URL = 'https://runner.example';
    process.env.RUNNER_SECRET = 'secret';
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      body: new Response('x'.repeat(4097)).body,
    }) as jest.Mock;
    await expect(
      new RunnerClient().execute({
        submissionId: 'test',
        language: 'javascript',
        source: 'x',
        hiddenTests: [{ input: '[]', expected: '[]' }],
        limits: {
          cpuTimeMs: 100,
          memoryMb: 64,
          wallTimeMs: 1000,
          outputBytes: 1024,
        },
      }),
    ).rejects.toMatchObject({
      response: {
        code: 'RUNNER_INVALID_RESPONSE',
      },
    });
  });
});
