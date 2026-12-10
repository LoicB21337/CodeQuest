import {
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { createHmac } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { IdempotencyService } from '../auth/idempotency.service';
import { decryptJson, encryptJson } from './test-crypto';
import { RunnerClient } from './runner.client';
import { calculateScore, median } from './scoring';
import {
  ChallengeInputDto,
  ChallengePatchDto,
  PublicListQueryDto,
  SubmissionDto,
  ThemeInputDto,
  ThemePatchDto,
} from './challenge.dto';

type AdminChallenge = Prisma.ChallengeGetPayload<{
  include: { theme: true };
}>;

@Injectable()
export class ChallengesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly idempotency: IdempotencyService,
    private readonly runner: RunnerClient,
  ) {}

  async listThemes() {
    const themes = await this.prisma.theme.findMany({
      where: { status: 'published' },
      orderBy: { name: 'asc' },
      include: {
        _count: {
          select: { challenges: { where: { status: 'published' } } },
        },
      },
    });
    return {
      items: themes.map((theme) => ({
        id: theme.id,
        name: theme.name,
        slug: theme.slug,
        description: theme.description,
        challengeCount: theme._count.challenges,
      })),
    };
  }

  async listChallenges(query: PublicListQueryDto) {
    const limit = query.limit;
    const items = await this.prisma.challenge.findMany({
      where: {
        status: 'published',
        theme: {
          status: 'published',
          ...(query.theme ? { slug: query.theme } : {}),
        },
        ...(query.difficulty ? { difficulty: query.difficulty } : {}),
        ...(query.cursor ? { id: { gt: query.cursor } } : {}),
      },
      include: { theme: true },
      orderBy: { id: 'asc' },
      take: limit + 1,
    });
    const hasMore = items.length > limit;
    const page = hasMore ? items.slice(0, limit) : items;
    return {
      items: page.map((challenge) => ({
        id: challenge.id,
        slug: challenge.slug,
        title: challenge.title,
        difficulty: challenge.difficulty,
        basePoints: challenge.basePoints,
        theme: {
          id: challenge.theme.id,
          name: challenge.theme.name,
          slug: challenge.theme.slug,
        },
      })),
      nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null,
    };
  }

  async getChallenge(id: string) {
    const challenge = await this.prisma.challenge.findFirst({
      where: { id, status: 'published', theme: { status: 'published' } },
      include: { theme: true },
    });
    if (!challenge) throw new NotFoundException();
    const limits = challenge.limits as {
      cpuTimeMs: number;
      memoryMb: number;
      wallTimeMs: number;
      outputBytes: number;
    };
    return {
      id: challenge.id,
      slug: challenge.slug,
      title: challenge.title,
      statement: challenge.statement,
      difficulty: challenge.difficulty,
      basePoints: challenge.basePoints,
      theme: {
        id: challenge.theme.id,
        name: challenge.theme.name,
        slug: challenge.theme.slug,
      },
      languages: challenge.languages,
      limits,
    };
  }

  async adminListThemes() {
    const themes = await this.prisma.theme.findMany({
      orderBy: { name: 'asc' },
    });
    return { items: themes };
  }

  async createTheme(input: ThemeInputDto) {
    return this.prisma.theme.create({
      data: { ...input, status: input.status ?? 'draft' },
    });
  }

  async patchTheme(id: string, input: ThemePatchDto) {
    const existing = await this.prisma.theme.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException();
    return this.prisma.theme.update({ where: { id }, data: input });
  }

  async adminListChallenges() {
    const challenges = await this.prisma.challenge.findMany({
      include: { theme: true },
      orderBy: { createdAt: 'desc' },
    });
    return {
      items: challenges.map((challenge) => this.adminChallengeView(challenge)),
    };
  }

  async createChallenge(input: ChallengeInputDto) {
    const theme = await this.prisma.theme.findUnique({
      where: { id: input.themeId },
    });
    if (!theme) throw new NotFoundException();
    const hidden = encryptJson(input.hiddenTests);
    return this.prisma.challenge.create({
      data: {
        themeId: input.themeId,
        slug: input.slug,
        title: input.title,
        statement: input.statement,
        difficulty: input.difficulty,
        basePoints: input.basePoints,
        perfMax: input.perfMax,
        optimalCpuMs: input.optimalCpuMs,
        maxCpuMs: input.maxCpuMs,
        languages: input.languages,
        limits: {
          cpuTimeMs: input.limits.cpuTimeMs,
          memoryMb: input.limits.memoryMb,
          wallTimeMs: input.limits.wallTimeMs,
          outputBytes: input.limits.outputBytes,
        },
        visibleTests: input.visibleTests.map(
          ({ input: testInput, expected }) => ({
            input: testInput,
            expected,
          }),
        ),
        hiddenTestsCiphertext: hidden.ciphertext,
        hiddenTestsIv: hidden.iv,
        hiddenTestsTag: hidden.tag,
        status: input.status ?? 'draft',
      },
    });
  }

  async patchChallenge(id: string, input: ChallengePatchDto) {
    const existing = await this.prisma.challenge.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException();
    let hidden: ReturnType<typeof encryptJson> | undefined;
    if (input.hiddenTests !== undefined)
      hidden = encryptJson(input.hiddenTests);
    return this.prisma.challenge.update({
      where: { id },
      data: {
        ...(input.themeId !== undefined
          ? { theme: { connect: { id: input.themeId } } }
          : {}),
        ...(input.slug !== undefined ? { slug: input.slug } : {}),
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.statement !== undefined
          ? { statement: input.statement }
          : {}),
        ...(input.difficulty !== undefined
          ? { difficulty: input.difficulty }
          : {}),
        ...(input.basePoints !== undefined
          ? { basePoints: input.basePoints }
          : {}),
        ...(input.perfMax !== undefined ? { perfMax: input.perfMax } : {}),
        ...(input.optimalCpuMs !== undefined
          ? { optimalCpuMs: input.optimalCpuMs }
          : {}),
        ...(input.maxCpuMs !== undefined ? { maxCpuMs: input.maxCpuMs } : {}),
        ...(input.languages !== undefined
          ? { languages: input.languages }
          : {}),
        ...(input.limits !== undefined
          ? {
              limits: {
                cpuTimeMs: input.limits.cpuTimeMs,
                memoryMb: input.limits.memoryMb,
                wallTimeMs: input.limits.wallTimeMs,
                outputBytes: input.limits.outputBytes,
              },
            }
          : {}),
        ...(input.visibleTests !== undefined
          ? {
              visibleTests: input.visibleTests.map(
                ({ input: testInput, expected }) => ({
                  input: testInput,
                  expected,
                }),
              ),
            }
          : {}),
        ...(hidden
          ? {
              hiddenTestsCiphertext: hidden.ciphertext,
              hiddenTestsIv: hidden.iv,
              hiddenTestsTag: hidden.tag,
            }
          : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        version: { increment: 1 },
      },
      include: { theme: true },
    });
  }

  async archiveChallenge(id: string) {
    const existing = await this.prisma.challenge.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException();
    return this.prisma.challenge.update({
      where: { id },
      data: { status: 'archived' },
    });
  }

  async submit(
    challengeId: string,
    userId: string,
    idempotencyKey: string,
    input: SubmissionDto,
  ) {
    const challenge = await this.prisma.challenge.findFirst({
      where: { id: challengeId, status: 'published' },
    });
    if (!challenge) throw new NotFoundException();
    const languages = challenge.languages as string[];
    if (!languages.includes(input.language)) {
      throw new ConflictException({
        code: 'LANGUAGE_NOT_ENABLED',
        message: 'The requested language is not enabled for this challenge.',
      });
    }
    const secret = process.env.AUTH_FINGERPRINT_SECRET;
    if (!secret || Buffer.byteLength(secret) < 32) {
      throw new ServiceUnavailableException({
        code: 'SERVICE_UNAVAILABLE',
        message: 'Submission protection is not configured.',
      });
    }
    const keyHash = createHmac('sha256', secret)
      .update(`submission\0${challengeId}\0${userId}\0${idempotencyKey}`)
      .digest();
    const scope = `submission:${challengeId}:${userId}`;
    const payload = JSON.stringify({
      language: input.language,
      source: input.source,
    });
    const claim = await this.idempotency.claim(scope, idempotencyKey, payload);
    if (claim === 'replay') {
      const replay = await this.prisma.submission.findFirst({
        where: { userId, challengeId, idempotencyKeyHash: keyHash },
      });
      if (!replay)
        throw new ConflictException({ code: 'IDEMPOTENCY_REPLAY_MISSING' });
      return this.submissionView(replay);
    }

    const source = encryptJson(input.source);
    let submission;
    let evaluationSaved = false;
    try {
      submission = await this.prisma.submission.create({
        data: {
          userId,
          challengeId,
          challengeVersion: challenge.version,
          language: input.language,
          sourceCiphertext: source.ciphertext,
          sourceIv: source.iv,
          sourceTag: source.tag,
          idempotencyKeyHash: keyHash,
          status: 'failed',
          testsPassed: 0,
          totalTests: 0,
          score: 0,
        },
      });
      const visible = challenge.visibleTests as unknown[];
      const hidden = decryptJson(
        challenge.hiddenTestsCiphertext,
        challenge.hiddenTestsIv,
        challenge.hiddenTestsTag,
      );
      if (!Array.isArray(hidden)) throw new Error('Invalid hidden tests');
      const limits = challenge.limits as {
        cpuTimeMs: number;
        memoryMb: number;
        wallTimeMs: number;
        outputBytes: number;
      };
      const evaluationCases = [...visible, ...hidden];
      if (
        !Array.isArray(evaluationCases) ||
        evaluationCases.length < 1 ||
        evaluationCases.length > 100 ||
        !evaluationCases.every(
          (testCase) =>
            typeof testCase === 'object' &&
            testCase !== null &&
            Object.keys(testCase).length === 2 &&
            typeof (testCase as { input?: unknown }).input === 'string' &&
            typeof (testCase as { expected?: unknown }).expected === 'string',
        )
      ) {
        throw new ServiceUnavailableException({
          code: 'RUNNER_INVALID_REQUEST',
          message: 'The challenge test cases are invalid.',
        });
      }
      const runner = await this.runner.execute({
        submissionId: submission.id,
        language: input.language,
        source: input.source,
        hiddenTests: evaluationCases as Array<{
          input: string;
          expected: string;
        }>,
        limits,
      });
      const allPassed =
        runner.status === 'passed' &&
        runner.testsPassed === runner.totalTests &&
        runner.totalTests > 0;
      const cpuMedian = median(runner.cpuTimeMs);
      const score = calculateScore(challenge, cpuMedian, allPassed);
      submission = await this.prisma.submission.update({
        where: { id: submission.id },
        data: {
          status: allPassed
            ? 'passed'
            : runner.status === 'failed'
              ? 'failed'
              : 'runner_error',
          testsPassed: runner.testsPassed,
          totalTests: runner.totalTests,
          score,
          cpuTimeMs: cpuMedian,
        },
      });
      if (allPassed) {
        await this.updateBestScore(userId, challengeId, submission.id, score);
      }
      evaluationSaved = true;
      await this.idempotency.complete(scope, idempotencyKey);
      return this.submissionView(submission);
    } catch (error) {
      if (!evaluationSaved && submission?.id) {
        await this.prisma.submission.deleteMany({
          where: { id: submission.id },
        });
      }
      await this.idempotency.release(scope, idempotencyKey);
      throw error;
    }
  }

  async leaderboard(cursor: string | undefined, limit: number) {
    const rows = await this.prisma.playerBestScore.findMany();
    const totals = new Map<
      string,
      { userId: string; username: string; score: number }
    >();
    for (const row of rows) {
      const current = totals.get(row.userId);
      totals.set(row.userId, {
        userId: row.userId,
        username: row.identityHidden ? 'Joueur supprimé' : row.username,
        score: (current?.score ?? 0) + row.score,
      });
    }
    const sorted = [...totals.values()].sort(
      (a, b) =>
        b.score - a.score ||
        a.username.localeCompare(b.username) ||
        a.userId.localeCompare(b.userId),
    );
    const start = cursor
      ? Math.max(0, sorted.findIndex((item) => item.userId === cursor) + 1)
      : 0;
    const page = sorted.slice(start, start + limit);
    const hasMore = start + limit < sorted.length;
    let previousScore: number | undefined;
    let previousRank = 0;
    return {
      items: page.map((item) => {
        const sortedIndex = sorted.findIndex(
          (entry) => entry.userId === item.userId,
        );
        if (previousScore !== item.score) {
          previousScore = item.score;
          previousRank = sortedIndex + 1;
        }
        return {
          rank: previousRank,
          userId: item.userId,
          username: item.username,
          score: item.score,
        };
      }),
      nextCursor: hasMore ? (page[page.length - 1]?.userId ?? null) : null,
    };
  }

  async permissions(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        roles: {
          include: {
            role: {
              include: { permissions: { include: { permission: true } } },
            },
          },
        },
      },
    });
    if (!user) throw new NotFoundException();
    return {
      permissions: [
        ...new Set(
          user.roles.flatMap((role) =>
            role.role.permissions.map(
              (permission) => permission.permission.code,
            ),
          ),
        ),
      ].sort(),
    };
  }

  private submissionView(submission: {
    id: string;
    status: string;
    testsPassed: number;
    totalTests: number;
    score: number;
    cpuTimeMs: number | null;
    createdAt: Date;
  }) {
    return {
      id: submission.id,
      status: submission.status,
      testsPassed: submission.testsPassed,
      totalTests: submission.totalTests,
      score: submission.score,
      cpuTimeMs: submission.cpuTimeMs ?? 0,
      createdAt: submission.createdAt.toISOString(),
    };
  }

  private async updateBestScore(
    userId: string,
    challengeId: string,
    submissionId: string,
    score: number,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        playerId: true,
        username: true,
        deletionRequestedAt: true,
      },
    });
    const opaqueUserId = user?.playerId ?? userId;
    const identityHidden = Boolean(user?.deletionRequestedAt);
    const existing = await this.prisma.playerBestScore.findUnique({
      where: { userId_challengeId: { userId: opaqueUserId, challengeId } },
    });
    if (!existing || score > existing.score) {
      await this.prisma.playerBestScore.upsert({
        where: { userId_challengeId: { userId: opaqueUserId, challengeId } },
        create: {
          userId: opaqueUserId,
          challengeId,
          submissionId,
          score,
          username: identityHidden
            ? 'Joueur supprimé'
            : (user?.username ?? 'Joueur supprimé'),
          identityHidden,
        },
        update: {
          submissionId,
          score,
          username: identityHidden
            ? 'Joueur supprimé'
            : (user?.username ?? 'Joueur supprimé'),
          identityHidden,
        },
      });
    }
  }

  private adminChallengeView(challenge: AdminChallenge) {
    return {
      id: challenge.id,
      themeId: challenge.themeId,
      slug: challenge.slug,
      title: challenge.title,
      statement: challenge.statement,
      difficulty: challenge.difficulty,
      basePoints: challenge.basePoints,
      perfMax: challenge.perfMax,
      optimalCpuMs: challenge.optimalCpuMs,
      maxCpuMs: challenge.maxCpuMs,
      languages: challenge.languages,
      limits: challenge.limits,
      visibleTests: challenge.visibleTests,
      status: challenge.status,
      hiddenTests: [],
    };
  }
}
