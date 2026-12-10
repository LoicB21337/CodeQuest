import { calculateScore, median } from './scoring';

describe('challenge scoring', () => {
  const challenge = {
    basePoints: 100,
    perfMax: 50,
    optimalCpuMs: 100,
    maxCpuMs: 200,
  };

  it('uses the median of five measurements', () => {
    expect(median([180, 90, 120, 110, 100])).toBe(110);
  });

  it('awards no score and no performance bonus unless every test passes', () => {
    expect(calculateScore(challenge, 100, false)).toBe(0);
  });

  it('applies the ±5 percent tolerance and linear performance factor', () => {
    expect(calculateScore(challenge, 94, true)).toBe(150);
    expect(calculateScore(challenge, 210, true)).toBe(100);
    expect(calculateScore(challenge, 100, true)).toBeGreaterThan(100);
  });
});
