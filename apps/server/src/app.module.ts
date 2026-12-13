import { type DynamicModule, Module } from '@nestjs/common';
import { AthletesModule } from './athletes/athletes.module.js';
import { AuditModule } from './audit/audit.module.js';
import { AuthModule } from './auth/auth.module.js';
import { BackupsModule } from './backups/backups.module.js';
import { BoardModule } from './board/board.module.js';
import { CategoriesModule } from './categories/categories.module.js';
import { ClubsModule } from './clubs/clubs.module.js';
import { CompetitionsModule } from './competitions/competitions.module.js';
import type { AppConfig } from './config/app-config.js';
import { ConfigModule } from './config/config.module.js';
import { DashboardModule } from './dashboard/dashboard.module.js';
import { DevicesModule } from './devices/devices.module.js';
import { DisplaysModule } from './displays/displays.module.js';
import { MaintenanceModule } from './maintenance/maintenance.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { RealtimeModule } from './realtime/realtime.module.js';
import { RegistrationsModule } from './registrations/registrations.module.js';
import { RolesModule } from './roles/roles.module.js';
import { RulesModule } from './rules/rules.module.js';
import { SandaModule } from './sanda/sanda.module.js';
import { TaoluModule } from './taolu/taolu.module.js';
import { RankingsModule } from './rankings/rankings.module.js';
import { SyncModule } from './sync/sync.module.js';
import { SystemModule } from './system/system.module.js';
import { UsersModule } from './users/users.module.js';

@Module({})
export class AppModule {
  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ConfigModule.forRoot(config),
        PrismaModule,
        MaintenanceModule,
        AuditModule,
        AuthModule,
        RealtimeModule,
        UsersModule,
        RolesModule,
        DevicesModule,
        SystemModule,
        DashboardModule,
        RulesModule,
        CompetitionsModule,
        ClubsModule,
        AthletesModule,
        CategoriesModule,
        RegistrationsModule,
        SandaModule,
        TaoluModule,
        RankingsModule,
        SyncModule,
        BoardModule,
        DisplaysModule,
        BackupsModule,
      ],
    };
  }
}
