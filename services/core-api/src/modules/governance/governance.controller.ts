import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { z } from 'zod';
import type { StaffRoleCode } from '@flare/proto';
import { GovernanceService } from './governance.service.js';

const SafeTokenField = (minLen: number, maxLen: number) =>
  z
    .string()
    .min(minLen)
    .max(maxLen)
    .refine((val) => !val.includes('|') && !val.includes(':'), {
      message: 'Pipe and colon delimiters are forbidden in identifier fields',
    });

const SafeScopeField = (minLen: number, maxLen: number) =>
  z
    .string()
    .min(minLen)
    .max(maxLen)
    .refine((val) => !val.includes('|'), { message: 'Pipe delimiter is forbidden' });

const RegisterStaffSchema = z.object({
  staffId: SafeTokenField(3, 64),
  handle: SafeTokenField(2, 64),
  role: z.number().int().min(1).max(6),
  passkeyPublicKeyPem: z.string().min(32),
  bootstrapTokenHmac: z.string().length(64).optional(),
  authorizerStaffId: SafeTokenField(3, 64).optional(),
  nonce: SafeTokenField(12, 128).optional(),
  signedAtUnixMs: z.number().int().positive().optional(),
  authorizerPasskeySig: z.string().min(16).optional(),
});

const ProposeNuclearSchema = z.object({
  actionCode: SafeTokenField(3, 80),
  targetScope: SafeScopeField(2, 120),
  payload: z.record(z.string(), z.unknown()),
  initiatorStaffId: SafeTokenField(3, 64),
  nonce: SafeTokenField(12, 128),
  signedAtUnixMs: z.number().int().positive(),
  initiatorPasskeySig: z.string().min(16),
});

const CosignNuclearSchema = z.object({
  cosignerStaffId: SafeTokenField(3, 64),
  nonce: SafeTokenField(12, 128),
  signedAtUnixMs: z.number().int().positive(),
  cosignerPasskeySig: z.string().min(16),
});

const RejectNuclearSchema = z.object({
  reviewerStaffId: SafeTokenField(3, 64),
  reason: SafeTokenField(4, 160),
  nonce: SafeTokenField(12, 128),
  signedAtUnixMs: z.number().int().positive(),
  reviewerPasskeySig: z.string().min(16),
});

const EnclaveBanSchema = z.object({
  actorStaffId: SafeTokenField(3, 64),
  deviceEnclaveId: SafeTokenField(8, 128),
  reason: SafeTokenField(4, 120),
  nonce: SafeTokenField(12, 128),
  signedAtUnixMs: z.number().int().positive(),
  staffPasskeySig: z.string().min(16),
});

@Controller('v1/governance')
export class GovernanceController {
  constructor(private readonly governance: GovernanceService) {}

  @Post('staff')
  async registerStaff(@Body() body: unknown) {
    const parsed = RegisterStaffSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException('INVALID_STAFF_REGISTRATION_PAYLOAD');
    }
    return this.governance.registerStaffPrincipal({
      ...parsed.data,
      role: parsed.data.role as StaffRoleCode,
    });
  }

  @Post('nuclear/propose')
  @HttpCode(202)
  async proposeDirective(@Body() body: unknown) {
    const parsed = ProposeNuclearSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException('INVALID_NUCLEAR_PROPOSAL_PAYLOAD');
    }
    return this.governance.proposeNuclearDirective(parsed.data);
  }

  @Post('nuclear/:directiveId/cosign')
  @HttpCode(200)
  async cosignDirective(
    @Param('directiveId') directiveId: string,
    @Body() body: unknown,
  ) {
    const parsed = CosignNuclearSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException('INVALID_NUCLEAR_COSIGN_PAYLOAD');
    }
    return this.governance.cosignNuclearDirective({
      directiveId,
      ...parsed.data,
    });
  }

  @Post('nuclear/:directiveId/reject')
  @HttpCode(200)
  async rejectDirective(
    @Param('directiveId') directiveId: string,
    @Body() body: unknown,
  ) {
    const parsed = RejectNuclearSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException('INVALID_NUCLEAR_REJECT_PAYLOAD');
    }
    return this.governance.rejectNuclearDirective({
      directiveId,
      ...parsed.data,
    });
  }

  @Post('safety/enclave-ban')
  @HttpCode(200)
  async banEnclave(@Body() body: unknown) {
    const parsed = EnclaveBanSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException('INVALID_ENCLAVE_BAN_PAYLOAD');
    }
    return this.governance.banHardwareEnclave(parsed.data);
  }

  @Get('audit/verify')
  async verifyAuditLedgerSummary() {
    return this.governance.verifyPublicAuditIntegritySummary();
  }

  @Get('audit/records')
  async readAuthenticatedAuditRecords(
    @Headers('x-staff-id') staffId: string | undefined,
    @Headers('x-staff-nonce') nonce: string | undefined,
    @Headers('x-staff-timestamp') tsRaw: string | undefined,
    @Headers('x-staff-signature') sig: string | undefined,
  ) {
    const signedAtUnixMs = Number(tsRaw);
    if (!staffId || !nonce || !Number.isFinite(signedAtUnixMs) || !sig) {
      throw new UnauthorizedException('MISSING_STAFF_AUDIT_HEADERS');
    }
    return this.governance.getAuthenticatedAuditRecords({
      staffId,
      nonce,
      signedAtUnixMs,
      staffPasskeySig: sig,
    });
  }
}
