import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AccessTokenGuard } from '../auth/access-token.guard';
import { CsrfGuard } from '../auth/csrf.guard';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { AuthenticatedRequest } from '../auth/request-principal';
import {
  ChallengeInputDto,
  ChallengePatchDto,
  LeaderboardQueryDto,
  PublicListQueryDto,
  SubmissionDto,
  ThemeInputDto,
  ThemePatchDto,
} from './challenge.dto';
import { ChallengesService } from './challenges.service';

@Controller('api/v1')
export class ChallengesController {
  constructor(private readonly challenges: ChallengesService) {}

  @Get('themes')
  themes() {
    return this.challenges.listThemes();
  }

  @Get('challenges')
  challengeList(@Query() query: PublicListQueryDto) {
    return this.challenges.listChallenges(query);
  }

  @Get('challenges/:id')
  challenge(@Param('id') id: string) {
    return this.challenges.getChallenge(id);
  }

  @Post('challenges/:id/submissions')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AccessTokenGuard, CsrfGuard)
  submit(
    @Param('id') id: string,
    @Headers('idempotency-key') key: string | undefined,
    @Body() input: SubmissionDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.challenges.submit(id, request.principal!.userId, key ?? '', input);
  }

  @Get('leaderboards/players')
  leaderboard(@Query() query: LeaderboardQueryDto) {
    return this.challenges.leaderboard(query.cursor, query.limit);
  }

  @Get('me/permissions')
  @UseGuards(AccessTokenGuard)
  permissions(@Req() request: AuthenticatedRequest) {
    return this.challenges.permissions(request.principal!.userId);
  }

  @Get('admin/themes')
  @UseGuards(AccessTokenGuard, PermissionsGuard)
  @RequirePermissions('challenge:write')
  adminThemes() {
    return this.challenges.adminListThemes();
  }

  @Post('admin/themes')
  @UseGuards(AccessTokenGuard, CsrfGuard, PermissionsGuard)
  @RequirePermissions('challenge:write')
  createTheme(@Body() input: ThemeInputDto) {
    return this.challenges.createTheme(input);
  }

  @Patch('admin/themes/:id')
  @UseGuards(AccessTokenGuard, CsrfGuard, PermissionsGuard)
  @RequirePermissions('challenge:write')
  patchTheme(@Param('id') id: string, @Body() input: ThemePatchDto) {
    return this.challenges.patchTheme(id, input);
  }

  @Get('admin/challenges')
  @UseGuards(AccessTokenGuard, PermissionsGuard)
  @RequirePermissions('challenge:write')
  adminChallenges() {
    return this.challenges.adminListChallenges();
  }

  @Post('admin/challenges')
  @UseGuards(AccessTokenGuard, CsrfGuard, PermissionsGuard)
  @RequirePermissions('challenge:write')
  createChallenge(@Body() input: ChallengeInputDto) {
    return this.challenges.createChallenge(input);
  }

  @Patch('admin/challenges/:id')
  @UseGuards(AccessTokenGuard, CsrfGuard, PermissionsGuard)
  @RequirePermissions('challenge:write')
  patchChallenge(@Param('id') id: string, @Body() input: ChallengePatchDto) {
    return this.challenges.patchChallenge(id, input);
  }

  @Delete('admin/challenges/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(AccessTokenGuard, CsrfGuard, PermissionsGuard)
  @RequirePermissions('challenge:write')
  async archiveChallenge(@Param('id') id: string): Promise<void> {
    await this.challenges.archiveChallenge(id);
  }
}
