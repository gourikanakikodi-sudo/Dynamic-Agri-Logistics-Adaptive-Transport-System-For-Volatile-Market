'use strict';

/**
 * Pricing Service (admin) — Adaptive pricing rule administration.
 *
 * Reads and mutates the dynamic-pricing rule set stored in pricing_config,
 * with RBAC enforced at the route layer (ADMIN/SUPER_ADMIN only) and an
 * audit log written for every mutation.
 */

const DynamicPricing = require('../../services/dynamicPricingService');
const AuditLog        = require('../auditlog/auditlog.service');
const { AUDIT_EVENTS } = require('../../constants/auditEvents.constants');

const getRules = async () => {
  const rules = await DynamicPricing.getRules();
  return { rules };
};

const updateRules = async (patch, actor) => {
  const rules = await DynamicPricing.updateRules(patch, actor._id);

  AuditLog.log({
    eventType:   AUDIT_EVENTS.PRICING_RULES_UPDATED,
    actorId:     actor._id,
    actorRole:   actor.role,
    targetModel: 'PricingConfig',
    targetId:    null,
    description: `Dynamic pricing rules updated by ${actor.email}`,
    metadata:    { patch },
    ipAddress:   actor._ipAddress,
  });

  return { rules };
};

const updateFuelIndex = async (index, actor) => {
  const rules = await DynamicPricing.updateFuelIndex(index, actor._id);

  AuditLog.log({
    eventType:   AUDIT_EVENTS.FUEL_INDEX_UPDATED,
    actorId:     actor._id,
    actorRole:   actor.role,
    targetModel: 'PricingConfig',
    targetId:    null,
    description: `Fuel price index set to ${index} by ${actor.email}`,
    metadata:    { fuelPriceIndex: index },
    ipAddress:   actor._ipAddress,
  });

  return { rules };
};

/**
 * Read-only simulation of the multiplier engine for the given region /
 * perishability — lets admins preview a fare multiplier without quoting.
 */
const simulateMultiplier = async (query) => {
  const stats = await DynamicPricing.gatherRegionStats(query.region || null);
  const rules = await DynamicPricing.getRules();

  const ctx = DynamicPricing.computeMultipliers({
    ...stats,
    fuelIndex: rules.fuel.index,
    month: new Date().getMonth() + 1,
    perishabilityLevel: query.perishabilityLevel || 'LOW',
    deadlineHoursRemaining: Number.POSITIVE_INFINITY, // preview: no urgency bump
    rules,
  });

  return { region: query.region || null, ...ctx };
};

module.exports = {
  getRules,
  updateRules,
  updateFuelIndex,
  simulateMultiplier,
};
