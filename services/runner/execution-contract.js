'use strict';

const MAX_REQUEST_BYTES = 1_048_576;
const MAX_RESPONSE_BYTES = 4_096;
const MAX_SOURCE_BYTES = 262_144;
const MAX_TEST_VALUE_BYTES = 65_536;
const MAX_HIDDEN_TESTS_BYTES = 524_288;
const LANGUAGES = Object.freeze(['javascript', 'python']);
const STATUSES = Object.freeze([
  'passed',
  'failed',
  'timeout',
  'resource_limit',
  'output_limit',
  'runner_error',
]);

function serializedByteLength(value) {
  try {
    const serialized = JSON.stringify(value);
    return typeof serialized === 'string'
      ? Buffer.byteLength(serialized, 'utf8')
      : Number.POSITIVE_INFINITY;
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

function isRecord(value) {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype ||
      Object.getPrototypeOf(value) === null)
  );
}

function hasExactKeys(value, expectedKeys) {
  if (!isRecord(value)) return false;
  const keys = Reflect.ownKeys(value);
  return (
    keys.length === expectedKeys.length &&
    keys.every(
      (key) =>
        typeof key === 'string' &&
        expectedKeys.includes(key) &&
        Object.getOwnPropertyDescriptor(value, key)?.enumerable === true &&
        Object.hasOwn(Object.getOwnPropertyDescriptor(value, key), 'value'),
    )
  );
}

function isIntegerInRange(value, minimum, maximum) {
  return Number.isInteger(value) && value >= minimum && value <= maximum;
}

function invalid(...errors) {
  return { ok: false, errors };
}

function validateExecutionRequest(value) {
  if (serializedByteLength(value) > MAX_REQUEST_BYTES) {
    return invalid('request exceeds the 1048576-byte limit');
  }
  if (
    !hasExactKeys(value, [
      'version',
      'submissionId',
      'language',
      'source',
      'hiddenTests',
      'limits',
    ])
  ) {
    return invalid('request must contain exactly the v1 fields');
  }
  if (value.version !== 1) return invalid('version must be 1');
  if (
    typeof value.submissionId !== 'string' ||
    !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value.submissionId)
  ) {
    return invalid('submissionId is invalid');
  }
  if (!LANGUAGES.includes(value.language)) {
    return invalid('language is not supported by this protocol version');
  }
  if (
    typeof value.source !== 'string' ||
    value.source.length === 0 ||
    Buffer.byteLength(value.source, 'utf8') > MAX_SOURCE_BYTES
  ) {
    return invalid('source must be non-empty and at most 262144 UTF-8 bytes');
  }
  if (
    !Array.isArray(value.hiddenTests) ||
    value.hiddenTests.length < 1 ||
    value.hiddenTests.length > 100
  ) {
    return invalid('hiddenTests must contain between 1 and 100 cases');
  }
  let testBytes = 0;
  for (const testCase of value.hiddenTests) {
    if (!hasExactKeys(testCase, ['input', 'expected'])) {
      return invalid(
        'each hidden test must contain exactly input and expected',
      );
    }
    if (
      typeof testCase.input !== 'string' ||
      typeof testCase.expected !== 'string'
    ) {
      return invalid('hidden test input and expected must be strings');
    }
    const inputBytes = Buffer.byteLength(testCase.input, 'utf8');
    const expectedBytes = Buffer.byteLength(testCase.expected, 'utf8');
    if (
      inputBytes > MAX_TEST_VALUE_BYTES ||
      expectedBytes > MAX_TEST_VALUE_BYTES
    ) {
      return invalid('each hidden test value is limited to 65536 UTF-8 bytes');
    }
    testBytes += inputBytes + expectedBytes;
  }
  if (testBytes > MAX_HIDDEN_TESTS_BYTES) {
    return invalid('hidden test values exceed the 524288-byte aggregate limit');
  }
  if (
    !hasExactKeys(value.limits, [
      'cpuTimeMs',
      'memoryMb',
      'wallTimeMs',
      'outputBytes',
    ]) ||
    !isIntegerInRange(value.limits.cpuTimeMs, 1, 10000) ||
    !isIntegerInRange(value.limits.memoryMb, 16, 512) ||
    !isIntegerInRange(value.limits.wallTimeMs, 1, 30000) ||
    !isIntegerInRange(value.limits.outputBytes, 1, 1048576)
  ) {
    return invalid(
      'limits are missing, malformed, or outside supported bounds',
    );
  }
  return { ok: true, value };
}

function validateExecutionResponse(value, request) {
  if (serializedByteLength(value) > MAX_RESPONSE_BYTES) {
    return invalid('response exceeds the 4096-byte limit');
  }
  if (
    !hasExactKeys(value, [
      'version',
      'status',
      'testsPassed',
      'totalTests',
      'cpuTimeMs',
    ])
  ) {
    return invalid('response must contain exactly the v1 result fields');
  }
  if (value.version !== 1) return invalid('version must be 1');
  if (!STATUSES.includes(value.status)) return invalid('status is invalid');
  if (
    !Number.isInteger(value.totalTests) ||
    value.totalTests < 1 ||
    (request && value.totalTests !== request.hiddenTests?.length)
  ) {
    return invalid('totalTests does not match the submitted test count');
  }
  if (
    !Number.isInteger(value.testsPassed) ||
    value.testsPassed < 0 ||
    value.testsPassed > value.totalTests
  ) {
    return invalid('testsPassed is outside the valid range');
  }
  if (
    (value.status === 'passed' && value.testsPassed !== value.totalTests) ||
    (value.status === 'failed' && value.testsPassed === value.totalTests)
  ) {
    return invalid('status is inconsistent with the test counts');
  }
  if (!Array.isArray(value.cpuTimeMs) || value.cpuTimeMs.length !== 5) {
    return invalid('cpuTimeMs must contain exactly five measurements');
  }
  const maxCpuTimeMs = request?.limits?.cpuTimeMs ?? 10000;
  if (
    !value.cpuTimeMs.every((measurement) =>
      isIntegerInRange(measurement, 0, maxCpuTimeMs),
    )
  ) {
    return invalid('CPU measurements must be integers within the CPU limit');
  }
  return { ok: true, value };
}

module.exports = {
  LANGUAGES,
  MAX_REQUEST_BYTES,
  MAX_RESPONSE_BYTES,
  STATUSES,
  validateExecutionRequest,
  validateExecutionResponse,
};
