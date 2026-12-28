import { DataSource } from 'typeorm';
import { FantasyService, fantasyWeek } from './fantasy.service';

describe('Fantasy weekly lineup', () => {
  it('starts a new week at midnight Monday in Argentina', () => {
    expect(fantasyWeek(new Date('2026-12-28T02:59:59Z'))).toBe('2026-12-21');
    expect(fantasyWeek(new Date('2026-12-28T03:00:00Z'))).toBe('2026-12-28');
  });

  it('groups matches from different competitions under the same weekly starter', async () => {
    const week = '2026-12-21';
    const player = {
      slot: 0, playerId: 12, playerName: 'Titular', clubName: 'Club', clubLogo: null,
      photo: null, position: null, status: 'final', opponent: 'Rival',
    };
    const query = jest.fn().mockResolvedValue([[
      { points: '2', detail: JSON.stringify({ ...player, matchId: 1, competition: 'Liga', resultPoints: 2 }) },
      { points: '-1', detail: JSON.stringify({ ...player, matchId: 2, competition: 'Copa', concededPoints: -1 }) },
      { points: '0', detail: JSON.stringify({ ...player, slot: 2, playerId: 14, matchId: null, status: 'none' }) },
    ]]);
    const service = new FantasyService({ query } as unknown as DataSource);
    const detail = await service.getWeeklyTeam(9, week);

    expect(detail.points).toBe(1);
    expect(detail.starters[0]).toMatchObject({
      slot: 0, playerId: 12, points: 1,
      matches: [
        { competition: 'Copa', points: -1, concededPoints: -1 },
        { competition: 'Liga', points: 2, resultPoints: 2 },
      ],
    });
    expect(detail.starters[1]).toMatchObject({ slot: 2, points: 0, matches: [] });
    expect(query).toHaveBeenCalledWith('CALL sp_ap_get_fantasy_standings(?, ?)', [week, 9]);
  });

  function serviceWithFullQuota() {
    const saved = { week: fantasyWeek(), changes: 2, version: 4 };
    const starter = { ...saved, slot: 0, id: 12, clubId: 3, name: 'Jugador', clubName: 'Club' };
    const query = jest.fn().mockResolvedValueOnce([[saved]]).mockResolvedValueOnce([[starter]]);
    const dataSource = { transaction: (action: Function) => action({ query }) } as unknown as DataSource;
    return { service: new FantasyService(dataSource), query, saved, starter };
  }

  it('refuses a third weekly replacement before locking the new player', async () => {
    const { service, query } = serviceWithFullQuota();
    await expect(service.saveSlot(10, 0, 13, 4)).rejects.toMatchObject({ status: 409 });
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('keeps free slots available even when both replacements were used', async () => {
    const { service, query, saved, starter } = serviceWithFullQuota();
    const player = { ...saved, version: 5, slot: 1, id: 13, clubId: 4, name: 'Otro jugador', clubName: 'Otro club' };
    query.mockResolvedValueOnce([[{ id: 13, clubId: 4 }]])
      .mockResolvedValueOnce([[{ affectedRows: 1 }]])
      .mockResolvedValueOnce([[{ affectedRows: 1 }]])
      .mockResolvedValueOnce([[starter, player]]);
    const result = await service.saveSlot(10, 1, 13, 4);
    expect(result.changes).toBe(2);
    expect(result.starters[1]?.id).toBe(13);
    expect(query).toHaveBeenCalledWith('CALL sp_ap_update_fantasy_lineup(?, ?, ?)', [10, saved.week, 2]);
  });
});
