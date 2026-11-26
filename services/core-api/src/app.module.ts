import 'reflect-metadata';
import { DynamicModule, Module } from '@nestjs/common';
import { Pool } from 'pg';
import { loadCoreApiConfig, type CoreApiConfig } from './common/config.js';
import { HealthController } from './common/health.controller.js';
import { NatsEventBusService } from './common/nats-bus.service.js';
import { TelemetryService } from './common/telemetry.js';
import { AuthController } from './modules/auth/auth.controller.js';
import { AuthService, CORE_API_CONFIG } from './modules/auth/auth.service.js';
import { EligibilityController } from './modules/eligibility/eligibility.controller.js';
import { EligibilityService } from './modules/eligibility/eligibility.service.js';
import { GovernanceController } from './modules/governance/governance.controller.js';
import { GovernanceService } from './modules/governance/governance.service.js';
import { OrbitsController } from './modules/orbits/orbits.controller.js';
import { OrbitsService } from './modules/orbits/orbits.service.js';
import { PodsController } from './modules/pods/pods.controller.js';
import { PodsService } from './modules/pods/pods.service.js';
import { PrivacyController } from './modules/privacy/privacy.controller.js';
import { PrivacyService } from './modules/privacy/privacy.service.js';
import { SerendipityController } from './modules/serendipity/serendipity.controller.js';
import { SerendipityService } from './modules/serendipity/serendipity.service.js';
import { BillingController } from './modules/billing/billing.controller.js';
import { BillingService } from './modules/billing/billing.service.js';
import { PartnersController } from './modules/partners/partners.controller.js';
import { PartnersService } from './modules/partners/partners.service.js';
import { CORE_CONTROL_STORE, type CoreControlStore } from './store/core-store.interface.js';
import { InMemoryCoreStore } from './store/in-memory-core.store.js';
import { PostgresCoreStore } from './store/postgres-core.store.js';

export interface CoreApiModuleOptions {
  readonly config?: CoreApiConfig;
  readonly customStore?: CoreControlStore;
}

@Module({})
export class CoreApiAppModule {
  static register(options: CoreApiModuleOptions = {}): DynamicModule {
    const config = options.config ?? loadCoreApiConfig();

    const storeProvider = {
      provide: CORE_CONTROL_STORE,
      useFactory: (): CoreControlStore => {
        if (options.customStore) {
          return options.customStore;
        }
        if (config.DATABASE_URL && config.NODE_ENV !== 'test') {
          const pool = new Pool({
            connectionString: config.DATABASE_URL,
            max: 25,
            idleTimeoutMillis: 30_000,
          });
          return new PostgresCoreStore(pool);
        }
        return new InMemoryCoreStore();
      },
    };

    return {
      module: CoreApiAppModule,
      controllers: [
        HealthController,
        AuthController,
        EligibilityController,
        GovernanceController,
        PrivacyController,
        PodsController,
        OrbitsController,
        SerendipityController,
        BillingController,
        PartnersController,
      ],
      providers: [
        { provide: CORE_API_CONFIG, useValue: config },
        storeProvider,
        TelemetryService,
        NatsEventBusService,
        AuthService,
        EligibilityService,
        GovernanceService,
        PrivacyService,
        PodsService,
        OrbitsService,
        SerendipityService,
        BillingService,
        PartnersService,
      ],
      exports: [
        CORE_CONTROL_STORE,
        TelemetryService,
        NatsEventBusService,
        AuthService,
        EligibilityService,
        GovernanceService,
        PrivacyService,
        PodsService,
        OrbitsService,
        SerendipityService,
        BillingService,
        PartnersService,
      ],
    };
  }
}
