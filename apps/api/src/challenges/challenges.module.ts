import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../prisma/prisma.module';
import { ChallengesController } from './challenges.controller';
import { ChallengesService } from './challenges.service';
import { RunnerClient } from './runner.client';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [ChallengesController],
  providers: [ChallengesService, RunnerClient],
})
export class ChallengesModule {}
