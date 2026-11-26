/**
 * Sovereign Overwatch Tactical Shell
 */

import { StaffRole, NuclearApprovalStatus } from '@flare/proto';
import {
  resolveSemanticTheme,
  type ThemeMode,
  type FlareSemanticTheme,
} from '@flare/ui-tokens';
import type {
  CommandModuleId,
  StaffSessionState,
  CommandPaletteAction,
  CommandContext,
  NuclearBarState,
  NuclearDirectiveSummary,
  ActionResult,
} from './types.js';

export class SovereignOverwatchShell {
  private currentTheme: ThemeMode = 'night';
  private currentModule: CommandModuleId = 'digital-twin';
  private currentMetro: string = 'ATX';
  private staffSession: StaffSessionState | null = null;
  private actions: Map<string, CommandPaletteAction> = new Map();
  private pendingDirectives: Map<string, NuclearDirectiveSummary> = new Map();
  private auditLog: Array<{ timestamp: number; actionId: string; staffId?: string; details: string }> = [];

  constructor(initialTheme: ThemeMode = 'night') {
    this.currentTheme = initialTheme;
    this.registerDefaultActions();
  }

  public getTheme(): ThemeMode {
    return this.currentTheme;
  }

  public getSemanticTheme(): FlareSemanticTheme {
    return resolveSemanticTheme(this.currentTheme, 'overwatch');
  }

  public toggleTheme(): ThemeMode {
    this.currentTheme = this.currentTheme === 'night' ? 'day' : 'night';
    this.logEvent('SYSTEM_THEME_TOGGLE', `Theme switched to ${this.currentTheme}`);
    return this.currentTheme;
  }

  public setTheme(mode: ThemeMode): ThemeMode {
    this.currentTheme = mode;
    this.logEvent('SYSTEM_THEME_SET', `Theme explicitly set to ${this.currentTheme}`);
    return this.currentTheme;
  }

  public getActiveModule(): CommandModuleId {
    return this.currentModule;
  }

  public setActiveModule(moduleId: CommandModuleId): void {
    this.currentModule = moduleId;
    this.logEvent('MODULE_NAVIGATION', `Navigated to module: ${moduleId}`);
  }

  public getActiveMetro(): string {
    return this.currentMetro;
  }

  public setActiveMetro(metro: string): void {
    this.currentMetro = metro;
    this.logEvent('METRO_SWITCH', `Active metro switched to: ${metro}`);
  }

  public authenticateStaff(session: StaffSessionState): void {
    this.staffSession = session;
    this.logEvent('STAFF_PASSKEY_LOGIN', `Staff authenticated: ${session.handle} (${session.staffId})`);
  }

  public logoutStaff(): void {
    if (this.staffSession) {
      this.logEvent('STAFF_LOGOUT', `Staff logged out: ${this.staffSession.handle}`);
      this.staffSession = null;
    }
  }

  public getStaffSession(): StaffSessionState | null {
    return this.staffSession;
  }

  public registerAction(action: CommandPaletteAction): void {
    this.actions.set(action.id, action);
  }

  public getActions(query?: string): readonly CommandPaletteAction[] {
    const list = Array.from(this.actions.values());
    if (!query || query.trim() === '') {
      return list;
    }
    const q = query.toLowerCase();
    return list.filter(a => a.label.toLowerCase().includes(q) || a.id.toLowerCase().includes(q));
  }

  public async executeCommand(actionId: string): Promise<ActionResult> {
    const action = this.actions.get(actionId);
    if (!action) {
      return { success: false, message: `Command not found: ${actionId}` };
    }

    if (action.requiredRole !== undefined) {
      if (!this.staffSession) {
        return { success: false, message: 'Authentication required for this action' };
      }
      const isFounder = this.staffSession.role === StaffRole.STAFF_ROLE_FOUNDER_SOVEREIGN;
      if (!isFounder && this.staffSession.role !== action.requiredRole) {
        return { success: false, message: 'Insufficient role privileges' };
      }
    }

    const context: CommandContext = {
      activeModule: this.currentModule,
      staffSession: this.staffSession,
      themeMode: this.currentTheme,
      activeMetro: this.currentMetro,
      setModule: (m) => this.setActiveModule(m),
      setMetro: (m) => this.setActiveMetro(m),
      toggleTheme: () => this.toggleTheme(),
    };

    try {
      const result = await action.execute(context);
      this.logEvent(actionId, result.message);
      return result;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logEvent(`${actionId}_FAILED`, msg);
      return { success: false, message: msg };
    }
  }

  public addNuclearDirective(directive: NuclearDirectiveSummary): void {
    this.pendingDirectives.set(directive.directiveId, directive);
    this.logEvent('NUCLEAR_DIRECTIVE_PROPOSED', `Directive ${directive.directiveId} proposed: ${directive.actionCode}`);
  }

  public cosignNuclearDirective(directiveId: string, cosignerStaffId: string): ActionResult {
    const dir = this.pendingDirectives.get(directiveId);
    if (!dir) {
      return { success: false, message: 'Directive not found' };
    }
    if (dir.status !== NuclearApprovalStatus.NUCLEAR_APPROVAL_STATUS_PENDING_SECOND_KEY) {
      return { success: false, message: 'Directive is not pending second-key approval' };
    }
    if (dir.initiatorStaffId === cosignerStaffId) {
      return { success: false, message: 'Self-cosigning is strictly forbidden by Two-Key Nuclear Protocol' };
    }
    if (Date.now() > dir.expiresAtUnixMs) {
      return { success: false, message: 'Directive has expired' };
    }

    const updated: NuclearDirectiveSummary = {
      ...dir,
      status: NuclearApprovalStatus.NUCLEAR_APPROVAL_STATUS_EXECUTED,
    };
    this.pendingDirectives.set(directiveId, updated);
    this.logEvent('NUCLEAR_DIRECTIVE_COSIGNED', `Directive ${directiveId} co-signed by ${cosignerStaffId}`);
    return { success: true, message: `Directive ${directiveId} executed successfully` };
  }

  public getNuclearBarState(): NuclearBarState {
    const now = Date.now();
    const list = Array.from(this.pendingDirectives.values()).filter(
      (d) =>
        d.status === NuclearApprovalStatus.NUCLEAR_APPROVAL_STATUS_PENDING_SECOND_KEY &&
        d.expiresAtUnixMs > now,
    );
    const canCosign = this.staffSession !== null &&
      (this.staffSession.role === StaffRole.STAFF_ROLE_FOUNDER_SOVEREIGN ||
       this.staffSession.role === StaffRole.STAFF_ROLE_SRE_OPS);

    return {
      pendingDirectives: list,
      canCosign,
      activeActionNotice: list.length > 0 ? `${list.length} Nuclear directive(s) pending approval` : null,
    };
  }

  public getAuditLog() {
    return [...this.auditLog];
  }

  private logEvent(actionId: string, details: string): void {
    this.auditLog.push({
      timestamp: Date.now(),
      actionId,
      staffId: this.staffSession?.staffId,
      details,
    });
  }

  private registerDefaultActions(): void {
    this.registerAction({
      id: 'cmd.toggle-theme',
      label: 'Toggle Tactical Theme (Day / Night)',
      shortcut: 'Ctrl+Shift+T',
      category: 'system',
      execute: (ctx) => {
        ctx.toggleTheme();
        return { success: true, message: `Switched theme to ${this.currentTheme}` };
      },
    });

    const modules: Array<{ id: CommandModuleId; label: string }> = [
      { id: 'digital-twin', label: 'Navigate: 3D Digital Twin' },
      { id: 'hsge-war-room', label: 'Navigate: HSGE-OMEGA X-Ray' },
      { id: 'oracle-console', label: 'Navigate: ORACLE OLAP Copilot' },
      { id: 'showdown-director', label: 'Navigate: 9:09 Showdown Director' },
      { id: 'city-ignition', label: 'Navigate: City Ignition & Ring Sizing' },
      { id: 'mirror-safety', label: 'Navigate: Phantom Mirror-Pod Safety' },
      { id: 'demand-gap-radar', label: 'Navigate: B2B Demand-Gap Radar' },
      { id: 'finops-ticker', label: 'Navigate: Live FinOps Ticker' },
      { id: 'dunbar-science', label: 'Navigate: Dunbar Orbit Graph Science' },
      { id: 'sre-chaos', label: 'Navigate: SRE Chaos & Kill-Switches' },
      { id: 'remote-theme-ota', label: 'Navigate: Remote Theme & OTA Config' },
      { id: 'legal-vault', label: 'Navigate: Legal Vault (CCPA/PIPEDA Shred)' },
      { id: 'merkle-verifier', label: 'Navigate: Merkle Audit Verifier' },
    ];

    for (const m of modules) {
      this.registerAction({
        id: `nav.${m.id}`,
        label: m.label,
        category: 'navigation',
        execute: (ctx) => {
          ctx.setModule(m.id);
          return { success: true, message: `Opened module ${m.id}` };
        },
      });
    }

    this.registerAction({
      id: 'nuclear.emergency-killswitch',
      label: 'Two-Key Nuclear: Trip Global Realtime Kill-Switch',
      category: 'nuclear',
      requiredRole: StaffRole.STAFF_ROLE_FOUNDER_SOVEREIGN,
      execute: () => {
        return {
          success: true,
          message: 'Nuclear kill-switch directive proposed. Awaiting second authorized key.',
        };
      },
    });
  }
}
