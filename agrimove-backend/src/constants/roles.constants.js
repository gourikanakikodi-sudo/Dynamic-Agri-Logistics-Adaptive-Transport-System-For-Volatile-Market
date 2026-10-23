'use strict';

/**
 * User Role Constants
 *
 * Single source of truth for all roles in the system.
 * Used by: User model enum, JWT payload, RBAC middleware, route guards.
 * Never use raw strings like "ADMIN" in code — always import from here.
 */
const ROLES = Object.freeze({
  SUPER_ADMIN: 'SUPER_ADMIN',
  ADMIN: 'ADMIN',
  FARMER: 'FARMER',
  BUYER: 'BUYER',
  AGENT: 'AGENT',
  LOGISTICS_PROVIDER: 'LOGISTICS_PROVIDER',
  DRIVER: 'DRIVER',
});

// Roles that have access to admin panel
const ADMIN_ROLES = Object.freeze([ROLES.SUPER_ADMIN, ROLES.ADMIN]);

// Roles that can create shipment requests
const SHIPPER_ROLES = Object.freeze([ROLES.FARMER, ROLES.BUYER, ROLES.AGENT]);

// All valid role values as an array (useful for Mongoose enum and Zod validation)
const ALL_ROLES = Object.freeze(Object.values(ROLES));

// Roles that are publicly registerable (Admin/SuperAdmin are created manually)
const REGISTERABLE_ROLES = Object.freeze([
  ROLES.FARMER,
  ROLES.BUYER,
  ROLES.AGENT,
  ROLES.LOGISTICS_PROVIDER,
  ROLES.DRIVER,
]);

module.exports = { ROLES, ADMIN_ROLES, SHIPPER_ROLES, ALL_ROLES, REGISTERABLE_ROLES };
