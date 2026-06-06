import { randomUUID } from 'node:crypto';
import type { RelativeSizingInput, RelativeSizingResult, RiskCheckInput, RiskCheckResult } from '@floorsignal/domain';
import { nowIso } from '@floorsignal/domain';

export class RelativeSizingEngine {
  calculate(input: RelativeSizingInput, requireApprovalAboveCents = 0): RelativeSizingResult {
    if (input.sourcePortfolioValueCents <= 0) {
      throw new Error('sourcePortfolioValueCents must be positive');
    }

    const sourcePositionBps = Math.round((input.sourceTradeNotionalCents / input.sourcePortfolioValueCents) * 10000);
    const unclampedNotionalCents = Math.round(
      input.subscriberAllocatedCapitalCents * (sourcePositionBps / 10000) * input.subscriberRiskMultiplier
    );
    let finalNotionalCents = unclampedNotionalCents;
    const clampsApplied: string[] = [];

    const maxPositionCents = Math.floor(input.subscriberAllocatedCapitalCents * (input.maxPositionBps / 10000));
    if (finalNotionalCents > maxPositionCents) {
      finalNotionalCents = maxPositionCents;
      clampsApplied.push('max_position_bps');
    }

    if (finalNotionalCents > input.maxSingleTradeCents) {
      finalNotionalCents = input.maxSingleTradeCents;
      clampsApplied.push('max_single_trade');
    }

    if (finalNotionalCents > input.availableCashCents) {
      finalNotionalCents = input.availableCashCents;
      clampsApplied.push('available_cash');
    }

    if (finalNotionalCents < input.minimumOrderCents) {
      finalNotionalCents = 0;
      clampsApplied.push('minimum_order_size');
    }

    return {
      sourcePositionBps,
      unclampedNotionalCents,
      finalNotionalCents,
      clampsApplied,
      requiresApproval: requireApprovalAboveCents > 0 && finalNotionalCents >= requireApprovalAboveCents
    };
  }
}

export class RiskEngine {
  evaluate(input: RiskCheckInput): RiskCheckResult {
    const reasons: string[] = [];
    const warnings: string[] = [];
    const clampsApplied: string[] = [];

    if (!input.disclosuresAccepted) reasons.push('disclosure_required');
    if (input.subscription.status !== 'active') reasons.push('subscription_not_active');
    if (!input.account.paper && !input.account.tradingEnabled) reasons.push('broker_trading_permission_missing');
    if (!input.rules.allowMargin && input.signal.side === 'buy' && input.order.notionalCents > input.account.cashCents) {
      reasons.push('insufficient_cash_margin_disabled');
    }
    if (input.rules.excludedSymbols.map((symbol) => symbol.toUpperCase()).includes(input.signal.symbol.toUpperCase())) {
      reasons.push('symbol_excluded_by_user_rule');
    }
    if (!input.rules.allowedAssetClasses.includes(input.signal.assetClass)) {
      reasons.push('asset_class_not_allowed');
    }
    if (input.order.notionalCents > input.rules.maxSingleTradeCents) {
      reasons.push('max_single_trade_exceeded');
    }

    const maxPositionCents = Math.floor(input.rules.allocatedCapitalCents * (input.rules.maxPositionBps / 10000));
    if (input.order.notionalCents > maxPositionCents) {
      reasons.push('max_position_bps_exceeded');
    }

    const maxDailyLossCents = Math.floor(input.rules.allocatedCapitalCents * (input.rules.maxDailyLossBps / 10000));
    if (Math.abs(input.dailyLossCents) >= maxDailyLossCents && maxDailyLossCents > 0) {
      reasons.push('max_daily_loss_reached');
    }

    if (input.tradesToday >= input.rules.maxTradeCountPerDay) {
      reasons.push('max_trades_per_day_reached');
    }

    if (input.openOrderSymbols.includes(input.signal.symbol.toUpperCase())) {
      reasons.push('duplicate_open_order_for_symbol');
    }

    if (!input.marketOpen && input.signal.orderType === 'market') {
      reasons.push('market_closed_for_market_order');
    }

    if (input.quoteAgeMs > 60_000) {
      reasons.push('quote_too_old');
    }

    for (const halt of input.activeHalts.filter((halt) => halt.active)) {
      if (halt.haltType === 'global') reasons.push('global_halt_active');
      if (halt.haltType === 'broker' && halt.targetId === input.account.brokerConnectionId) reasons.push('broker_halt_active');
      if (halt.haltType === 'symbol' && String(halt.targetId).toUpperCase() === input.signal.symbol.toUpperCase()) {
        reasons.push('symbol_halt_active');
      }
      if (halt.haltType === 'strategy' && halt.targetId === input.signal.strategyProfileId) reasons.push('strategy_halt_active');
      if (halt.haltType === 'user' && halt.targetId === input.scope.userId) reasons.push('user_halt_active');
      if (halt.haltType === 'subscription' && halt.targetId === input.subscription.id) reasons.push('subscription_halt_active');
    }

    if (input.order.notionalCents >= input.rules.requireApprovalAboveCents && input.rules.requireApprovalAboveCents > 0) {
      warnings.push('approval_threshold_reached');
    }
    if (!input.rules.allowOptions && input.signal.assetClass === 'options') {
      reasons.push('options_disabled_by_default');
    }
    if (input.signal.assetClass === 'stocks' && input.rules.maxTradeCountPerDay >= 3) {
      warnings.push('pattern_day_trading_review_may_apply');
    }

    let decision: RiskCheckResult['decision'] = 'PASS';
    if (reasons.some((reason) => reason.includes('halt') || reason === 'max_daily_loss_reached')) {
      decision = reasons.includes('global_halt_active') ? 'KILL_SWITCH' : 'PAUSE_SUBSCRIPTION';
    } else if (reasons.length > 0) {
      decision = 'BLOCK';
    } else if (warnings.includes('approval_threshold_reached') || input.rules.mode === 'approval_required') {
      decision = 'REQUIRE_APPROVAL';
    }

    if (input.order.notionalCents < input.signal.notionalCents) {
      clampsApplied.push('relative_sizing_or_risk_limit');
    }

    return {
      id: randomUUID(),
      decision,
      reasons,
      warnings,
      computedExposureCents: input.order.notionalCents,
      clampsApplied,
      ruleVersion: input.rules.version,
      createdAt: nowIso()
    };
  }
}
