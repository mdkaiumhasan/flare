/**
 * Command Center Types and Shared State Contracts
 */

import type { StaffRoleCode, NuclearApprovalStatusCode } from '@flare/proto';
import type { ThemeMode } from '@flare/ui-tokens';

export type CommandModuleId =
  | 'digital-twin'       // Module 1: 3D Digital Twin
  | 'hsge-war-room'      // Module 2: HSGE-OMEGA X-Ray & War-Room
  | 'oracle-console'     // Module 3: ORACLE Console
  | 'showdown-director'  // Module 4: 9:09 Director
  | 'city-ignition'      // Module 5: City Ignition
  | 'mirror-safety'      // Module 6: Phantom Mirror-Pod Safety
  | 'demand-gap-radar'   // Module 7: B2B Demand-Gap Radar
  | 'finops-ticker'      // Module 8: Live FinOps Ticker
  | 'dunbar-science'     // Module 9: Dunbar Science
  | 'sre-chaos'          // Module 10: SRE Chaos & Kill-Switches
  | 'remote-theme-ota'   // Module 11: Remote Theme & OTA
  | 'legal-vault'        // Module 12: Legal Vault
  | 'merkle-verifier';   // Module 13: Merkle Audit Verifier

export interface StaffSessionState {
  readonly staffId: string;
  readonly handle: string;
  readonly role: StaffRoleCode;
  readonly authenticatedAtUnixMs: number;
  readonly credentialId: string;
}

export interface CommandPaletteAction {
  readonly id: string;
  readonly label: string;
  readonly shortcut?: string;
  readonly category: 'navigation' | 'nuclear' | 'system' | 'telemetry';
  readonly execute: (context: CommandContext) => Promise<ActionResult> | ActionResult;
  readonly requiredRole?: StaffRoleCode;
}

export interface ActionResult {
  readonly success: boolean;
  readonly message: string;
  readonly data?: unknown;
}

export interface CommandContext {
  readonly activeModule: CommandModuleId;
  readonly staffSession: StaffSessionState | null;
  readonly themeMode: ThemeMode;
  readonly activeMetro: string;
  readonly setModule: (module: CommandModuleId) => void;
  readonly setMetro: (metro: string) => void;
  readonly toggleTheme: () => void;
}

export interface NuclearBarState {
  readonly pendingDirectives: readonly NuclearDirectiveSummary[];
  readonly canCosign: boolean;
  readonly activeActionNotice: string | null;
}

export interface NuclearDirectiveSummary {
  readonly directiveId: string;
  readonly actionCode: string;
  readonly targetScope: string;
  readonly initiatorStaffId: string;
  readonly status: NuclearApprovalStatusCode;
  readonly expiresAtUnixMs: number;
}
