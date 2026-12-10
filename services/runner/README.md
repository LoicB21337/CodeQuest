# Runner boundary

This directory defines the version 1 protocol boundary only. **No runner
service, client, execution engine, or isolation implementation is delivered.**
The API must treat an unconfigured or unavailable runner as unavailable; it
must not execute submissions locally or report a fabricated result.

## HTTP protocol

The API sends `POST {RUNNER_URL}/v1/executions` over HTTPS with
`Content-Type: application/json` and
`Authorization: Bearer <dedicated runner secret>`. The secret is configured
outside source control and must be high entropy, rotated, and never logged or
returned. The runner must authenticate before processing the body. The API
must reject non-success HTTP responses, timeouts, and invalid responses as
runner failures (the public submission API reports HTTP 503).

The request is exactly the following shape (no additional properties):

```json
{
  "version": 1,
  "submissionId": "submission-123",
  "language": "javascript",
  "source": "function sort(values) { return values.sort(); }",
  "hiddenTests": [
    { "input": "[3,1]", "expected": "[1,3]" }
  ],
  "limits": {
    "cpuTimeMs": 1000,
    "memoryMb": 128,
    "wallTimeMs": 5000,
    "outputBytes": 65536
  }
}
```

`language` is one of `javascript` or `python`; a deployment must only accept a
language when it has deliberately enabled a matching runtime. `submissionId`
matches `[A-Za-z0-9][A-Za-z0-9._:-]{0,127}`. `source` is non-empty and at most
262144 UTF-8 bytes. There must be 1–100 `hiddenTests`, each containing only
string `input` and `expected` values (at most 65536 UTF-8 bytes each and 524288
bytes combined). Limits are positive integer milliseconds/bytes or integer
memory MiB in these ranges: CPU 1–10000 ms, memory 16–512 MiB, wall clock
1–30000 ms, and output 1–1048576 bytes. The entire JSON request body must be
limited to 1048576 bytes at the HTTP parser, before JSON decoding.

A successful call returns HTTP 200 and exactly:

```json
{
  "version": 1,
  "status": "passed",
  "testsPassed": 1,
  "totalTests": 1,
  "cpuTimeMs": [5, 6, 4, 5, 5]
}
```

Allowed statuses are `passed`, `failed`, `timeout`, `resource_limit`,
`output_limit`, and `runner_error`. `passed` means every submitted test passed;
`failed` means at least one did not. The counts must be integers with
`0 <= testsPassed <= totalTests`; `totalTests` must equal the submitted test
count. The result always includes exactly five integer CPU-time measurements
in milliseconds, each between zero and the requested CPU limit. These are five
measurements of the submitted solution's evaluation; the API, not the runner,
derives the score from them. Other statuses indicate evaluation did not
complete normally and must never be treated as a successful submission.
Responses are limited to 4096 bytes.

The plan also describes repeating reference executions to establish performance
benchmarks. This request carries no reference solution, so these five response
measurements describe the submitted solution; reference benchmark runs must be
managed separately by the trusted API/deployment and not added to this payload.

Use the machine-readable [request JSON Schema](execution-v1.schema.json) and
[response JSON Schema](execution-response-v1.schema.json) together with the
runtime validators and types in `execution-contract.js` and
`execution-contract.d.ts`. The validator enforces the byte and cross-field
rules the schemas cannot express. It rejects unknown fields so test data,
output, diagnostics, and reference solutions cannot cross back in the result.
The response contains no per-test values or user source.

## Security requirements

The eventual runner deployment must provide real process isolation; this
contract alone is not a sandbox. Authenticate API-to-runner traffic, use TLS,
keep the secret separate from application/user data, and apply request-size
limits before parsing. Execute untrusted code only in a disposable isolated
environment with CPU, memory, wall-clock, and output limits enforced by the
runtime boundary. Deny network access, host filesystem access, credentials,
and access to internal services; do not log source or hidden test contents.
Never return test inputs/expected values, program output, diagnostics, or
reference solutions. Fail closed on authentication, parsing, execution,
timeout, or response-validation errors.

Run the dependency-free contract tests with:

```sh
node --test services/runner/execution-contract.test.js
```
