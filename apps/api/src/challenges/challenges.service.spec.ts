import { ChallengesService } from './challenges.service';
import { ServiceUnavailableException } from '@nestjs/common';
import { encryptJson } from './test-crypto';

describe('ChallengesService public contract', () => {
  it('includes the theme object in public challenge list items', async () => {
    const prisma = {
      challenge: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: '550e8400-e29b-41d4-a716-446655440000',
            slug: 'bubble-sort',
            title: 'Bubble Sort',
            difficulty: 2,
            basePoints: 100,
            theme: {
              id: '660e8400-e29b-41d4-a716-446655440000',
              name: 'Tri',
              slug: 'tri',
            },
          },
        ]),
      },
    };
    const service = new ChallengesService(
      prisma as never,
      {} as never,
      {} as never,
    );
    await expect(service.listChallenges({ limit: 25 })).resolves.toMatchObject({
      items: [
        {
          theme: {
            id: '660e8400-e29b-41d4-a716-446655440000',
            name: 'Tri',
            slug: 'tri',
          },
        },
      ],
    });
    expect(prisma.challenge.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: 'published',
          theme: { status: 'published' },
        }),
      }),
    );
  });

  it('omits hidden tests from administrative challenge responses', async () => {
    const challenge = {
      id: '550e8400-e29b-41d4-a716-446655440000',
      themeId: '660e8400-e29b-41d4-a716-446655440000',
      slug: 'bubble-sort',
      title: 'Bubble Sort',
      statement: 'Sort an array.',
      difficulty: 2,
      basePoints: 100,
      perfMax: 50,
      optimalCpuMs: 100,
      maxCpuMs: 200,
      languages: ['javascript'],
      limits: {},
      visibleTests: [],
      status: 'draft',
      theme: {
        id: '660e8400-e29b-41d4-a716-446655440000',
        name: 'Tri',
        slug: 'tri',
      },
    };
    const prisma = {
      challenge: { findMany: jest.fn().mockResolvedValue([challenge]) },
    };
    const service = new ChallengesService(
      prisma as never,
      {} as never,
      {} as never,
    );

    const response = await service.adminListChallenges();

    expect(response.items[0]).not.toHaveProperty('hiddenTests');
  });

  it('allows admin theme creation to publish explicitly and defaults to draft', async () => {
    const create = jest
      .fn()
      .mockResolvedValueOnce({ status: 'published' })
      .mockResolvedValueOnce({ status: 'draft' });
    const prisma = { theme: { create } };
    const service = new ChallengesService(
      prisma as never,
      {} as never,
      {} as never,
    );
    await service.createTheme({
      name: 'Tri',
      slug: 'tri',
      description: '',
      status: 'published',
    });
    await service.createTheme({
      name: 'Graphes',
      slug: 'graphes',
      description: '',
    });
    expect(create).toHaveBeenNthCalledWith(1, {
      data: {
        name: 'Tri',
        slug: 'tri',
        description: '',
        status: 'published',
      },
    });
    expect(create).toHaveBeenNthCalledWith(2, {
      data: {
        name: 'Graphes',
        slug: 'graphes',
        description: '',
        status: 'draft',
      },
    });
  });

  it('shows deleted identities without exposing database IDs in the leaderboard', async () => {
    const prisma = {
      playerBestScore: {
        findMany: jest.fn().mockResolvedValue([
          {
            userId: '770e8400-e29b-41d4-a716-446655440000',
            username: 'Joueur supprimé',
            identityHidden: true,
            score: 150,
          },
          {
            userId: '880e8400-e29b-41d4-a716-446655440000',
            username: 'alice',
            identityHidden: false,
            score: 100,
          },
        ]),
      },
    };
    const service = new ChallengesService(
      prisma as never,
      {} as never,
      {} as never,
    );
    const page = await service.leaderboard(undefined, 25);
    expect(page.items[0]).toEqual({
      rank: 1,
      userId: '770e8400-e29b-41d4-a716-446655440000',
      username: 'Joueur supprimé',
      score: 150,
    });
  });

  it('cleans a failed runner attempt so retrying the same key can claim again', async () => {
    process.env.HIDDEN_TESTS_ENCRYPTION_KEY = '1'.repeat(64);
    process.env.AUTH_FINGERPRINT_SECRET = '0123456789abcdef0123456789abcdef';
    const hidden = encryptJson([{ input: '[]', expected: '[]' }]);
    const challenge = {
      id: '550e8400-e29b-41d4-a716-446655440000',
      status: 'published',
      version: 1,
      languages: ['javascript'],
      limits: {
        cpuTimeMs: 100,
        memoryMb: 64,
        wallTimeMs: 1000,
        outputBytes: 1024,
      },
      visibleTests: [],
      hiddenTestsCiphertext: hidden.ciphertext,
      hiddenTestsIv: hidden.iv,
      hiddenTestsTag: hidden.tag,
      basePoints: 100,
      perfMax: 50,
      optimalCpuMs: 100,
      maxCpuMs: 200,
    };
    const prisma = {
      challenge: { findFirst: jest.fn().mockResolvedValue(challenge) },
      submission: {
        create: jest
          .fn()
          .mockResolvedValueOnce({
            id: '660e8400-e29b-41d4-a716-446655440000',
          })
          .mockResolvedValueOnce({
            id: '770e8400-e29b-41d4-a716-446655440000',
          }),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    const idempotency = {
      claim: jest.fn().mockResolvedValue('claimed'),
      release: jest.fn().mockResolvedValue(undefined),
      complete: jest.fn().mockResolvedValue(undefined),
    };
    const runner = {
      execute: jest.fn().mockRejectedValue(
        new ServiceUnavailableException({
          code: 'RUNNER_UNAVAILABLE',
          message: 'runner unavailable',
        }),
      ),
    };
    const service = new ChallengesService(
      prisma as never,
      idempotency as never,
      runner as never,
    );
    const submit = () =>
      service.submit(
        challenge.id,
        '880e8400-e29b-41d4-a716-446655440000',
        '950e8400-e29b-41d4-a716-446655440000',
        { language: 'javascript', source: 'sort()' },
      );
    await expect(submit()).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(submit()).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(prisma.submission.deleteMany).toHaveBeenCalledTimes(2);
    expect(idempotency.release).toHaveBeenCalledTimes(2);
  });
});
