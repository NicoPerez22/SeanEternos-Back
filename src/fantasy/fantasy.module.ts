import { Module } from '@nestjs/common';
import { UserModule } from 'src/user/user.module';
import { FantasyController } from './fantasy.controller';
import { FantasyService } from './fantasy.service';

@Module({
  imports: [UserModule],
  controllers: [FantasyController],
  providers: [FantasyService],
})
export class FantasyModule {}
