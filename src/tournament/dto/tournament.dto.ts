export class CreateTournamentDto {
  name: string;
  logo: string;
  formatId?: number;
  teamsIds: number[];
  enableDraft: boolean;
  groups?: any[];
  startDate?: string | null;
  endDate?: string | null;
  legs?: number;
  competitionSettings?: {
    promotionCount: number;
    relegationCount: number;
    promotionPlayoffCount?: number;
    relegationPlayoffCount?: number;
    playoffCount?: number;
  };
}