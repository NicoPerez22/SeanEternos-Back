import { Body, Controller, Get, Param, ParseIntPipe, Post, Put, Query, Req, UnauthorizedException, UseGuards } from '@nestjs/common';
import { AuthGuard } from 'src/auth/auth.guard';
import { UserService } from 'src/user/user.service';
import { FantasyService } from './fantasy.service';

@Controller('fantasy')
@UseGuards(AuthGuard)
export class FantasyController {
  constructor(private readonly fantasy: FantasyService, private readonly users: UserService) {}

  @Get('lineup')
  async getLineup(@Req() request: { user?: { email?: string } }) {
    return this.fantasy.getLineup(await this.userId(request));
  }

  @Put('lineup/slots/:slot')
  async saveSlot(
    @Req() request: { user?: { email?: string } },
    @Param('slot', ParseIntPipe) slot: number,
    @Body() body: { playerId?: unknown; version?: unknown },
  ) {
    return this.fantasy.saveSlot(await this.userId(request), slot, body?.playerId, body?.version);
  }

  @Post('lineup/import')
  async importLineup(@Req() request: { user?: { email?: string } }, @Body() body: { playerIds?: unknown }) {
    return this.fantasy.importLineup(await this.userId(request), body?.playerIds);
  }

  @Get('standings')
  async getStandings(
    @Req() request: { user?: { email?: string } },
    @Query('week') week?: string,
  ) {
    return this.fantasy.getStandings(await this.userId(request), week);
  }

  @Get('standings/users/:userId')
  async getWeeklyTeam(
    @Req() request: { user?: { email?: string } },
    @Param('userId', ParseIntPipe) userId: number,
    @Query('week') week: string,
  ) {
    await this.userId(request);
    return this.fantasy.getWeeklyTeam(userId, week);
  }

  private async userId(request: { user?: { email?: string } }): Promise<number> {
    const email = request.user?.email;
    const user = email ? await this.users.findOneByEmail(email) : null;
    if (!user) throw new UnauthorizedException();
    return user.id;
  }
}
