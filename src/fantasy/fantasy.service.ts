import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { callProcedureCommand, callProcedureRows } from 'shared/database/stored-procedure';

const STARTERS = 7;
const CHANGE_LIMIT = 2;
const argentinaDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function fantasyWeek(date = new Date()): string {
  const parts = argentinaDate.formatToParts(date);
  const value = (type: string) => Number(parts.find(part => part.type === type)?.value);
  const localDay = new Date(Date.UTC(value('year'), value('month') - 1, value('day')));
  localDay.setUTCDate(localDay.getUTCDate() - (localDay.getUTCDay() + 6) % 7);
  return localDay.toISOString().slice(0, 10);
}

interface Starter {
  id: number;
  name: string;
  clubId: number;
  clubName: string;
  clubLogo?: string;
  photo?: string;
  position?: string;
  rating?: number;
}

export interface Lineup {
  starters: (Starter | null)[];
  week: string;
  changes: number;
  version: number;
}

type MatchStatus = 'none' | 'pending' | 'void' | 'final';

interface StandingDetailRow {
  place: number | null;
  userId: number;
  displayName: string;
  points: number | string;
  detail: string | StandingContribution | null;
}

interface MatchContribution {
  matchId: number | null;
  competition: string | null;
  opponent: string | null;
  status: MatchStatus;
  teamGoals: number | null;
  opponentGoals: number | null;
  goals: number;
  yellowCards: number;
  redCard: number;
  goalPoints: number;
  cardPoints: number;
  concededPoints: number;
  resultPoints: number;
}

interface StandingContribution extends MatchContribution {
  slot: number;
  playerId: number;
  playerName: string;
  clubName: string;
  clubLogo: string | null;
  photo: string | null;
  position: string | null;
}

export interface FantasyWeeklyTeam {
  week: string;
  points: number;
  starters: {
    slot: number;
    playerId: number;
    playerName: string;
    clubName: string;
    clubLogo: string | null;
    photo: string | null;
    position: string | null;
    points: number;
    matches: (MatchContribution & { points: number })[];
  }[];
}

@Injectable()
export class FantasyService {
  constructor(private readonly dataSource: DataSource) {}

  getLineup(userId: number): Promise<Lineup> {
    return this.readLineup(this.dataSource, userId, fantasyWeek());
  }

  async getStandings(userId: number, week?: string) {
    const currentWeek = fantasyWeek();
    if (week !== undefined) this.assertScoringWeek(week, currentWeek);
    const [weeks, rows] = await Promise.all([
      callProcedureRows<{ week: string }>(this.dataSource, 'sp_ap_get_fantasy_scoring_weeks', []),
      callProcedureRows<StandingDetailRow>(this.dataSource, 'sp_ap_get_fantasy_standings', [week ?? null, null]),
    ]);
    const standings = rows.map(row => ({
      position: Number(row.place),
      userId: Number(row.userId),
      name: row.displayName,
      points: Number(row.points),
      isMe: Number(row.userId) === userId,
    }));
    const availableWeeks = [...new Set([currentWeek, ...weeks.map(item => item.week)])].sort().reverse();
    return { currentWeek, weeks: availableWeeks, standings };
  }

  async getWeeklyTeam(userId: number, week: string): Promise<FantasyWeeklyTeam> {
    if (!Number.isSafeInteger(userId) || userId <= 0) throw new BadRequestException('Usuario inválido.');
    this.assertScoringWeek(week, fantasyWeek());
    const rows = await callProcedureRows<StandingDetailRow>(this.dataSource, 'sp_ap_get_fantasy_standings', [week, userId]);
    const bySlot = new Map<number, FantasyWeeklyTeam['starters'][number]>();
    for (const row of rows) {
      const detail: StandingContribution | null = typeof row.detail === 'string' ? JSON.parse(row.detail) : row.detail;
      if (!detail) continue;
      const { slot, playerId, playerName, clubName, clubLogo, photo, position, ...match } = detail;
      const starter = bySlot.get(slot) ?? { slot, playerId, playerName, clubName, clubLogo, photo, position, points: 0, matches: [] };
      const points = Number(row.points);
      starter.points += points;
      if (match.matchId != null) starter.matches.push({ ...match, points });
      bySlot.set(slot, starter);
    }
    const starters = [...bySlot.values()].sort((a, b) => a.slot - b.slot);
    for (const starter of starters) {
      starter.matches.sort((a, b) => (a.competition ?? '').localeCompare(b.competition ?? '') || Number(a.matchId) - Number(b.matchId));
    }
    return { week, starters, points: starters.reduce((sum, player) => sum + player.points, 0) };
  }

  private assertScoringWeek(week: string, currentWeek: string): void {
    if (typeof week !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(week) || week < '1000-01-01' || week > currentWeek) {
      throw new BadRequestException('La semana seleccionada no es válida.');
    }
    const date = new Date(week + 'T00:00:00Z');
    if (date.getUTCDay() !== 1 || date.toISOString().slice(0, 10) !== week) {
      throw new BadRequestException('Elegí el lunes de una semana de Fantasy.');
    }
  }

  async saveSlot(userId: number, slot: number, playerId: unknown, version: unknown): Promise<Lineup> {
    if (!Number.isInteger(slot) || slot < 0 || slot >= STARTERS
      || !this.isPlayerId(playerId) || typeof version !== 'number' || !Number.isSafeInteger(version) || version < 0) {
      throw new BadRequestException('La selección de Fantasy es inválida.');
    }

    return this.dataSource.transaction(async manager => {
      const week = await this.lockLineup(manager, userId);
      const current = await this.readLineup(manager, userId, week);
      const previous = current.starters[slot];
      if (previous?.id === playerId) return current;
      if (current.version !== version) {
        throw new ConflictException('La alineación cambió en otra sesión. Revisá el equipo actualizado.');
      }
      if (previous && current.changes >= CHANGE_LIMIT) {
        throw new ConflictException('Ya usaste los 2 cambios de esta semana.');
      }

      const player = await this.lockPlayer(manager, playerId);
      if (current.starters.some((starter, index) => index !== slot &&
        (starter?.id === playerId || starter?.clubId === player.clubId))) {
        throw new ConflictException('Ya tenés un titular de ese club.');
      }

      await callProcedureCommand(manager, 'sp_ap_save_fantasy_starter', [userId, slot, playerId, player.clubId]);
      await callProcedureCommand(manager, 'sp_ap_update_fantasy_lineup', [userId, week, current.changes + (previous ? 1 : 0)]);
      return this.readLineup(manager, userId, week);
    });
  }

  async importLineup(userId: number, playerIds: unknown): Promise<Lineup> {
    if (!Array.isArray(playerIds) || playerIds.length !== STARTERS
      || !playerIds.every(id => id === null || this.isPlayerId(id))
      || !playerIds.some(id => id !== null)) {
      throw new BadRequestException('El equipo guardado en este navegador no es válido.');
    }

    return this.dataSource.transaction(async manager => {
      const week = await this.lockLineup(manager, userId);
      const current = await this.readLineup(manager, userId, week);
      if (current.version !== 0) {
        throw new ConflictException('La cuenta ya tiene un equipo de Fantasy.');
      }

      const clubs = new Set<number>();
      // Orden estable de bloqueo cuando dos usuarios importan jugadores en común.
      const selections = playerIds.map((id, slot) => ({ id, slot }))
        .filter(selection => selection.id !== null)
        .sort((a, b) => a.id - b.id);

      for (const { id, slot } of selections) {
        const player = await this.lockPlayer(manager, id);
        if (clubs.has(player.clubId)) {
          throw new ConflictException('El equipo guardado tiene más de un titular del mismo club.');
        }
        clubs.add(player.clubId);
        await callProcedureCommand(manager, 'sp_ap_save_fantasy_starter', [userId, slot, id, player.clubId]);
      }
      await callProcedureCommand(manager, 'sp_ap_update_fantasy_lineup', [userId, week, 0]);
      return this.readLineup(manager, userId, week);
    });
  }

  private async lockLineup(manager: EntityManager, userId: number): Promise<string> {
    await callProcedureRows(manager, 'sp_ap_lock_fantasy_lineup', [userId, fantasyWeek()]);
    return fantasyWeek();
  }

  private async lockPlayer(manager: EntityManager, playerId: number): Promise<{ clubId: number }> {
    const [player] = await callProcedureRows(manager, 'sp_ap_lock_fantasy_player', [playerId]);
    if (!player) throw new BadRequestException('El jugador no está habilitado o no tiene club.');
    return { clubId: Number(player.clubId) };
  }

  private async readLineup(executor: DataSource | EntityManager, userId: number, week: string): Promise<Lineup> {
    const rows = await callProcedureRows(executor, 'sp_ap_get_fantasy_lineup', [userId]);
    const starters: Lineup['starters'] = Array<Starter | null>(STARTERS).fill(null);
    for (const row of rows) {
      if (row.slot == null) continue;
      starters[Number(row.slot)] = {
        id: Number(row.id),
        name: [row.name, row.lastName].filter(Boolean).join(' '),
        clubId: Number(row.clubId),
        clubName: row.clubName,
        clubLogo: row.clubLogo ?? undefined,
        photo: row.photo ?? undefined,
        position: row.position ?? undefined,
        rating: Number(row.rating) > 0 ? Number(row.rating) : undefined,
      };
    }
    return {
      starters, week, version: Number(rows[0]?.version ?? 0),
      changes: rows[0]?.week === week ? Number(rows[0].changes) : 0,
    };
  }

  private isPlayerId(value: unknown): value is number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
  }
}
