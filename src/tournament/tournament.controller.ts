import { MAX_MATCH_REPORT_IMAGES, MAX_MATCH_REPORT_IMAGE_BYTES } from './match-report-images.constants';
import { FilesInterceptor } from '@nestjs/platform-express';
import { TournamentService } from './tournament.service';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
  UseInterceptors,
  UploadedFiles,
} from '@nestjs/common';
import { CreateTournamentDto } from './dto/tournament.dto';
import { AuthGuard } from 'src/auth/auth.guard';
import { UserService } from 'src/user/user.service';
import { RoundResultService, resultError } from './round-result.service';

@Controller('tournament')
export class TournamentController {
  constructor(
    private tournamentService: TournamentService,
    private readonly roundResultService: RoundResultService,
    private readonly userService: UserService,
  ) {}

  @Get('rounds/:roundId/result')
  getRoundResult(@Param('roundId', ParseIntPipe) roundId: number) {
    return this.roundResultService.getResult(roundId);
  }

  @Put('rounds/:roundId/result')
  @UseGuards(AuthGuard)
  async updateRoundResult(
    @Param('roundId', ParseIntPipe) roundId: number,
    @Body() body: any,
    @Req() request: any,
  ) {
    await this.requireAdmin(request);
    return this.roundResultService.updateResult(roundId, body);
  }

  /** El JWT solo trae el email: el rol se consulta en la base. */
  private async requireAdmin(request: any) {
    const user = request.user?.email
      ? await this.userService.findOneByEmail(request.user.email)
      : null;
    if (!user || Number(user.idRol) !== 1) {
      throw resultError(
        HttpStatus.FORBIDDEN,
        'Esta operación requiere permisos de administración',
      );
    }
    return user;
  }

  @Get('formats')
  getFormats() {
    return this.tournamentService.getFormats();
  }

  @Get('seasons/:seasonId/weeks')
  getWeeks(@Param('seasonId', ParseIntPipe) seasonId: number) {
    return this.tournamentService.getWeeks(seasonId);
  }

  @Post('season-weeks/:weekId/assignments')
  addMatchdaysToWeek(
    @Param('weekId', ParseIntPipe) weekId: number,
    @Body() dto: any,
  ) {
    return this.tournamentService.addAssignmentsToWeek(weekId, dto);
  }

  @Delete('season-weeks/assignments/:assignmentId')
  removeAssignmentFromWeek(
    @Param('assignmentId', ParseIntPipe) assignmentId: number,
  ) {
    return this.tournamentService.removeAssignmentFromWeek(assignmentId);
  }

  @Delete('season-weeks/:weekId')
  deleteWeek(@Param('weekId', ParseIntPipe) weekId: number) {
    return this.tournamentService.deleteWeek(weekId);
  }

  @Get('rounds/summary')
  getRoundsSummary(@Query('idTournament', ParseIntPipe) idTournament: number) {
    return this.tournamentService.getRoundsSummary(idTournament);
  }

  @Get('admin/match-report-drafts')
  @UseGuards(AuthGuard)
  async adminListDrafts(
    @Req() request: any,
    @Query('status') status?: string,
    @Query('tournamentId') tournamentId?: string,
  ) {
    await this.requireAdmin(request);
    return await this.tournamentService.listDrafts({
      status: status ?? null,
      tournamentId: tournamentId ? Number(tournamentId) : null,
    });
  }

  @Get('admin/match-report-drafts/:draftId')
  @UseGuards(AuthGuard)
  async adminGetDraftDetail(@Req() request: any, @Param('draftId', ParseIntPipe) draftId: number) {
    await this.requireAdmin(request);
    return await this.tournamentService.getDraftDetail(draftId);
  }

  @Post('admin/match-report-drafts/:draftId/review')
  @UseGuards(AuthGuard)
  async adminReviewDraft(
    @Req() request: any,
    @Param('draftId', ParseIntPipe) draftId: number,
    @Body()
    dto: {
      adminId: number;
      action: 'approve' | 'reject' | 'null_match';
      reviewNote?: string;
    },
  ) {
    const admin = await this.requireAdmin(request);
    if (!['approve', 'reject', 'null_match'].includes(dto?.action)) {
      throw resultError(HttpStatus.BAD_REQUEST, 'Acción de revisión inválida');
    }
    return this.tournamentService.reviewDraft(draftId, { ...dto, adminId: admin.id });
  }

  @Post()
  @UseGuards(AuthGuard)
  async createTournament(@Body() dto: CreateTournamentDto, @Req() request: any) {
    await this.requireAdmin(request);
    return await this.tournamentService.createTournament(dto);
  }

  // Rounds de un equipo (opcionalmente filtradas por tournamentId)
  @Get('team/:teamId/rounds')
  async getRoundsByTeam(
    @Param('teamId', ParseIntPipe) teamId: number,
    @Query('tournamentId') tournamentId?: string,
  ) {
    return await this.tournamentService.getRoundsByTeamId(
      teamId,
      tournamentId != null && tournamentId !== ''
        ? Number(tournamentId)
        : undefined,
    );
  }

  // Rounds KO de un torneo
  @Get(':id/admin/configuration')
  @UseGuards(AuthGuard)
  async getConfiguration(@Param('id', ParseIntPipe) id: number, @Req() request: any) {
    await this.requireAdmin(request);
    return this.tournamentService.getConfiguration(id);
  }

  @Put(':id/admin/configuration')
  @UseGuards(AuthGuard)
  async updateConfiguration(@Param('id', ParseIntPipe) id: number, @Body() body: any, @Req() request: any) {
    await this.requireAdmin(request);
    return this.tournamentService.updateConfiguration(id, body);
  }

  @Post(':id/admin/bracket')
  @UseGuards(AuthGuard)
  async generateBracket(@Param('id', ParseIntPipe) id: number, @Body() body: any, @Req() request: any) {
    await this.requireAdmin(request);
    return this.tournamentService.generateBracket(id, body?.teamIds, body?.previousRound, body?.tiebreaks);
  }

  @Get(':id/rounds/ko')
  async getKORoundsByTournament(
    @Param('id', ParseIntPipe) tournamentId: number,
  ) {
    return await this.tournamentService.getKORoundsByTournamentId(tournamentId);
  }

  @Get(':roundId/teams')
  async getTeamsByRound(@Param('roundId', ParseIntPipe) roundId: number) {
    return await this.tournamentService.getTeamsByRound(roundId);
  }

  @Get()
  async getTournaments() {
    return await this.tournamentService.getTournament();
  }

  @Get(':id')
  async getTournamentById(@Param('id') id: number) {
    return await this.tournamentService.getTournamentById(id);
  }

  @Delete('delete/:id')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.tournamentService.removeTournament(id);
  }

  @Get(':id/standings')
  getStandings(@Param('id') tournamentId: number) {
    return this.tournamentService.getStandings(tournamentId);
  }

  @Get(':id/stats')
  getTournamentStats(@Param('id') tournamentId: number) {
    return this.tournamentService.getTournamentStats(tournamentId);
  }

  @Get(':id/ranking')
  getRanking(@Param('id') tournamentId: number) {
    return this.tournamentService.getRankingLeague(tournamentId);
  }

  @Get(':id/groups')
  getRankingGroups(@Param('id') tournamentId: number) {
    return this.tournamentService.getRankingGroups(tournamentId);
  }

  @Get(':id/highlights')
  getHighlights(@Param('id') tournamentId: number) {
    return this.tournamentService.getHighlights(tournamentId);
  }

  @Get(':id/cards')
  getRedCards(@Param('id') tournamentId: number) {
    return this.tournamentService.getCardsLeaders(tournamentId);
  }

  @Get(':id/:page')
  getRoundsPagination(
    @Param('id') tournamentId: number,
    @Param('page') page: number,
  ) {
    return this.tournamentService.getRoundsPaginated(tournamentId, page);
  }

  @Post('/report')
  async saveReport(@Body() dto: any) {
    return await this.tournamentService.saveMatchReport(dto);
  }

  @Post(':id/draft/start')
  async startDraft(@Param('id') tournamentId: number) {
    return await this.tournamentService.executeDraftAsync(tournamentId);
  }

  @Get(':id/status')
  getStatusDraft(@Param('id') tournamentId: number) {
    return this.tournamentService.getDraftStatus(tournamentId);
  }

  @Post('preview')
  @UseGuards(AuthGuard)
  @UseInterceptors(
    FilesInterceptor('images', MAX_MATCH_REPORT_IMAGES, {
      limits: { fileSize: MAX_MATCH_REPORT_IMAGE_BYTES + 1, fields: 1 },
    }),
  )
  async preview(
    @Body() body: any,
    @Req() request: any,
    @UploadedFiles() files: Express.Multer.File[] = [],
  ) {
    const user = await this.userService.findOneByEmail(request.user.email);
    if (!user) throw resultError(HttpStatus.FORBIDDEN, 'Usuario no autorizado');

    let report: any;
    try {
      report = typeof body?.report === 'string' ? JSON.parse(body.report) : body;
    } catch {
      throw resultError(HttpStatus.BAD_REQUEST, 'Reporte inválido');
    }
    return this.tournamentService.createDraft(report, user, files);
  }

  @Post('null-match')
  async nullMatch(@Body() dto: any) {
    return this.tournamentService.nullMatch(dto);
  }

  @Post('/weeks')
  async createWeek(@Body() dto: any) {
    return this.tournamentService.createWeek(dto);
  }

}
