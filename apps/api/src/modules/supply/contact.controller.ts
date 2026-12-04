import { BadRequestException, Body, Controller, Get, Inject, NotFoundException, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { Roles } from '../../common/rbac';
import { checkDecision, checkEnquiry, checkReply, checkReport, ENQUIRY_STATUSES, REPORT_STATUSES, tenantContactOpen } from './contact.rules';
import { ContactService } from './contact.service';
import { READ, WRITE } from './supply.roles';
import { pageLimit } from './supply.validation';

const uuid = () => new ParseUUIDPipe();
/** Sending is closed (404, as if absent) until TENANT_CONTACT_ENABLED=true. Reading one's own enquiries, and the manager and administrator screens, stay available. */
const gate = () => { if (!tenantContactOpen()) throw new NotFoundException('Not found'); };

@Controller()
export class ContactController {
  constructor(@Inject(ContactService) private svc: ContactService) {}

  // ----- any signed-in person -----
  @Post('me/enquiries')
  enquire(@Req() req: any, @Body() b: any) {
    gate(); const c = checkEnquiry(b); if (c.errors.length) throw new BadRequestException(c.errors.join('; '));
    return this.svc.createEnquiry(req.user.id, c.value);
  }

  @Post('me/listing-reports')
  report(@Req() req: any, @Body() b: any) {
    gate(); const c = checkReport(b); if (c.errors.length) throw new BadRequestException(c.errors.join('; '));
    return this.svc.createReport(req.user.id, c.value);
  }

  @Get('me/enquiries')
  mine(@Req() req: any) { return this.svc.mine(req.user.id); }

  // ----- the organisation that owns the listing -----
  @Get('orgs/:orgId/enquiries') @Roles(...READ)
  inbox(@Param('orgId', uuid()) orgId: string, @Query('status') status?: string, @Query('limit') limit?: string) {
    if (status && !(ENQUIRY_STATUSES as readonly string[]).includes(status)) throw new BadRequestException('unknown status');
    return this.svc.inbox(orgId, status, pageLimit(limit));
  }

  @Post('orgs/:orgId/enquiries/:id/seen') @Roles(...WRITE)
  seen(@Req() req: any, @Param('orgId', uuid()) orgId: string, @Param('id', uuid()) id: string) { return this.svc.act(orgId, id, req.user.id, 'seen'); }

  @Post('orgs/:orgId/enquiries/:id/reply') @Roles(...WRITE)
  reply(@Req() req: any, @Param('orgId', uuid()) orgId: string, @Param('id', uuid()) id: string, @Body() b: any) {
    const c = checkReply(b); if (c.errors.length) throw new BadRequestException(c.errors.join('; '));
    return this.svc.act(orgId, id, req.user.id, 'reply', c.value);
  }

  @Post('orgs/:orgId/enquiries/:id/close') @Roles(...WRITE)
  close(@Req() req: any, @Param('orgId', uuid()) orgId: string, @Param('id', uuid()) id: string) { return this.svc.act(orgId, id, req.user.id, 'close'); }

  @Get('orgs/:orgId/listing-reports') @Roles(...READ)
  against(@Param('orgId', uuid()) orgId: string, @Query('limit') limit?: string) { return this.svc.reportsAgainst(orgId, pageLimit(limit)); }

  // ----- platform administrators decide -----
  @Get('admin/listing-reports') @Roles('super_admin', 'support')
  queue(@Req() req: any, @Query('status') status?: string, @Query('limit') limit?: string) {
    if (status && !(REPORT_STATUSES as readonly string[]).includes(status)) throw new BadRequestException('unknown status');
    return this.svc.queue(req.user.id, status, pageLimit(limit));
  }

  @Post('admin/listing-reports/:id/decision') @Roles('super_admin', 'support')
  decide(@Req() req: any, @Param('id', uuid()) id: string, @Body() b: any) {
    const c = checkDecision(b); if (c.errors.length) throw new BadRequestException(c.errors.join('; '));
    return this.svc.decide(id, req.user.id, c.value);
  }
}
