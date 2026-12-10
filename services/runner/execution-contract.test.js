'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const {
  MAX_REQUEST_BYTES,
  validateExecutionRequest,
  validateExecutionResponse,
} = require('./execution-contract.js');

function request(overrides = {}) {
  return {
    version: 1,
    submissionId: 'submission-123',
    language: 'javascript',
    source: 'function sort(values) { return values.sort(); }',
    hiddenTests: [{ input: '[3,1]', expected: '[1,3]' }],
    limits: {
      cpuTimeMs: 1000,
      memoryMb: 128,
      wallTimeMs: 5000,
      outputBytes: 65536,
    },
    ...overrides,
  };
}

function response(overrides = {}) {
  return {
    version: 1,
    status: 'passed',
    testsPassed: 1,
    totalTests: 1,
    cpuTimeMs: [5, 6, 4, 5, 5],
    ...overrides,
  };
}

test('accepts a valid request and matching result without test data', () => {
  const execution = request();
  assert.equal(validateExecutionRequest(execution).ok, true);
  assert.equal(validateExecutionResponse(response(), execution).ok, true);
});

test('rejects unknown fields and unsupported languages', () => {
  assert.equal(
    validateExecutionRequest(request({ referenceSolution: 'secret' })).ok,
    false,
  );
  assert.equal(
    validateExecutionRequest(request({ language: 'ruby' })).ok,
    false,
  );
  assert.equal(
    validateExecutionResponse(response({ hiddenTests: [] }), request()).ok,
    false,
  );
});

test('rejects malformed, oversized, and out-of-bounds requests', () => {
  assert.equal(validateExecutionRequest(null).ok, false);
  assert.equal(
    validateExecutionRequest(
      request({ source: 'é'.repeat(131073) }),
    ).ok,
    false,
  );
  assert.equal(
    validateExecutionRequest(
      request({
        limits: {
          cpuTimeMs: 1001.5,
          memoryMb: 128,
          wallTimeMs: 5000,
          outputBytes: 65536,
        },
      }),
    ).ok,
    false,
  );
  assert.equal(
    validateExecutionRequest(
      request({
        hiddenTests: Array.from({ length: 101 }, () => ({
          input: '',
          expected: '',
        })),
      }),
    ).ok,
    false,
  );
  assert.equal(
    validateExecutionRequest(
      request({ source: 'x'.repeat(MAX_REQUEST_BYTES) }),
    ).ok,
    false,
  );
});

test('rejects inconsistent, malformed, or oversized results', () => {
  const execution = request();
  assert.equal(
    validateExecutionResponse(response({ testsPassed: 0 }), execution).ok,
    false,
  );
  assert.equal(
    validateExecutionResponse(response({ totalTests: 2 }), execution).ok,
    false,
  );
  assert.equal(
    validateExecutionResponse(response({ cpuTimeMs: [1, 2, 3, 4] }), execution)
      .ok,
    false,
  );
  assert.equal(
    validateExecutionResponse(
      response({ cpuTimeMs: [1, 2, 3, 4, 1001] }),
      execution,
    ).ok,
    false,
  );
  assert.equal(
    validateExecutionResponse(
      response({ status: 'runner_error', diagnostic: 'x'.repeat(5000) }),
      execution,
    ).ok,
    false,
  );
});
