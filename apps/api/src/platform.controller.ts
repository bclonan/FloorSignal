import { Body, Controller, Get, Headers, Param, Post, Query } from '@nestjs/common';
import {
  acceptDisclosureRequestSchema,
  adminHaltRequestSchema,
  adminResolveHaltRequestSchema,
  adminWorkflowFilterSchema,
  createStrategyRequestSchema,
  createSubscriptionRequestSchema,
  createTradeSignalRequestSchema,
  orderDecisionRequestSchema,
  replayWorkflowRequestSchema,
  signupRequestSchema
} from '@floorsignal/contracts';
import { PlatformService } from './platform.service.js';

type HeaderBag = Record<string, string | string[] | undefined>;

@Controller()
export class PlatformController {
  private readonly platform = new PlatformService();

  @Get('health')
  health() {
    return this.platform.health();
  }

  @Get('bootstrap')
  bootstrap(@Headers() headers: HeaderBag) {
    return this.platform.bootstrap(this.platform.scopeFromHeaders(headers));
  }

  @Post('auth/signup')
  signup(@Headers() headers: HeaderBag, @Body() body: unknown) {
    return this.platform.signup(this.platform.requestMetaFromHeaders(headers), signupRequestSchema.parse(body));
  }

  @Post('disclosures/accept')
  acceptDisclosure(@Headers() headers: HeaderBag, @Body() body: unknown) {
    return this.platform.acceptDisclosure(this.platform.scopeFromHeaders(headers), acceptDisclosureRequestSchema.parse(body));
  }

  @Post('brokers/paper/connect')
  connectPaperBroker(@Headers() headers: HeaderBag) {
    return this.platform.connectPaperBroker(this.platform.scopeFromHeaders(headers));
  }

  @Get('public/profiles')
  publicProfiles() {
    return this.platform.publicProfiles();
  }

  @Get('public/strategies')
  publicStrategies() {
    return this.platform.publicStrategies();
  }

  @Get('public/leaderboards')
  leaderboards() {
    return this.platform.leaderboards();
  }

  @Post('strategies')
  createStrategy(@Headers() headers: HeaderBag, @Body() body: unknown) {
    return this.platform.createStrategy(this.platform.scopeFromHeaders(headers), createStrategyRequestSchema.parse(body));
  }

  @Post('subscriptions')
  createSubscription(@Headers() headers: HeaderBag, @Body() body: unknown) {
    return this.platform.createSubscription(this.platform.scopeFromHeaders(headers), createSubscriptionRequestSchema.parse(body));
  }

  @Post('strategies/:strategyId/signals')
  createSignal(@Headers() headers: HeaderBag, @Param('strategyId') strategyId: string, @Body() body: unknown) {
    return this.platform.createSignal(
      this.platform.scopeFromHeaders(headers),
      strategyId,
      createTradeSignalRequestSchema.parse(body)
    );
  }

  @Get('approvals')
  approvals(@Headers() headers: HeaderBag) {
    return this.platform.approvals(this.platform.scopeFromHeaders(headers));
  }

  @Post('orders/:orderId/approve')
  approveOrder(@Headers() headers: HeaderBag, @Param('orderId') orderId: string, @Body() body: unknown) {
    return this.platform.approveOrder(this.platform.scopeFromHeaders(headers), orderId, orderDecisionRequestSchema.parse(body));
  }

  @Post('orders/:orderId/reject')
  rejectOrder(@Headers() headers: HeaderBag, @Param('orderId') orderId: string, @Body() body: unknown) {
    return this.platform.rejectOrder(this.platform.scopeFromHeaders(headers), orderId, orderDecisionRequestSchema.parse(body));
  }

  @Post('emergency/pause-all')
  pauseAll(@Headers() headers: HeaderBag, @Body() body: unknown) {
    return this.platform.pauseAll(this.platform.scopeFromHeaders(headers), orderDecisionRequestSchema.parse(body));
  }

  @Get('portfolio/attribution')
  attribution(@Headers() headers: HeaderBag) {
    return this.platform.portfolioAttribution(this.platform.scopeFromHeaders(headers));
  }

  @Get('admin/state')
  adminState(@Headers() headers: HeaderBag) {
    return this.platform.adminState(this.platform.scopeFromHeaders(headers));
  }

  @Get('admin/observability')
  adminObservability(@Headers() headers: HeaderBag) {
    return this.platform.adminObservability(this.platform.scopeFromHeaders(headers));
  }

  @Post('admin/halts')
  activateHalt(@Headers() headers: HeaderBag, @Body() body: unknown) {
    return this.platform.adminActivateHalt(this.platform.scopeFromHeaders(headers), adminHaltRequestSchema.parse(body));
  }

  @Post('admin/halts/:haltId/resolve')
  resolveHalt(@Headers() headers: HeaderBag, @Param('haltId') haltId: string, @Body() body: unknown) {
    return this.platform.adminResolveHalt(this.platform.scopeFromHeaders(headers), haltId, adminResolveHaltRequestSchema.parse(body));
  }

  @Get('admin/workflows')
  workflows(@Headers() headers: HeaderBag, @Query() query: Record<string, string | undefined>) {
    return this.platform.workflowsState(this.platform.scopeFromHeaders(headers), adminWorkflowFilterSchema.parse(query));
  }

  @Post('admin/workflows/:workflowId/replay')
  replayWorkflow(@Headers() headers: HeaderBag, @Param('workflowId') workflowId: string, @Body() body: unknown) {
    return this.platform.replayWorkflow(this.platform.scopeFromHeaders(headers), workflowId, replayWorkflowRequestSchema.parse(body) as never);
  }

  @Get('admin/machines/:machineName/mermaid')
  machineMermaid(@Headers() headers: HeaderBag, @Param('machineName') machineName: string) {
    return this.platform.machineMermaid(this.platform.scopeFromHeaders(headers), machineName);
  }
}
