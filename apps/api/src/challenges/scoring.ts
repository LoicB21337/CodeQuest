export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

export function calculateScore(
  challenge: {
    basePoints: number;
    perfMax: number;
    optimalCpuMs: number;
    maxCpuMs: number;
  },
  cpuMedianMs: number,
  allTestsPassed: boolean,
): number {
  if (!allTestsPassed) return 0;
  const effectiveOptimal = challenge.optimalCpuMs * 0.95;
  const effectiveMax = challenge.maxCpuMs * 1.05;
  if (cpuMedianMs <= effectiveOptimal) {
    return challenge.basePoints + challenge.perfMax;
  }
  if (cpuMedianMs >= effectiveMax) {
    return challenge.basePoints;
  }
  const span = effectiveMax - effectiveOptimal;
  const factor = span > 0 ? 1 - (cpuMedianMs - effectiveOptimal) / span : 0;
  return challenge.basePoints + Math.max(0, Math.round(challenge.perfMax * factor));
}
