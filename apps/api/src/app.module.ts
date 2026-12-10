import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { AppController } from './app.controller';
import { PrismaModule } from './prisma/prisma.module';
import { UsersModule } from './users/users.module';
import { ChallengesModule } from './challenges/challenges.module';

@Module({
  imports: [PrismaModule, AuthModule, UsersModule, ChallengesModule],
  controllers: [AppController],
})
export class AppModule {}
