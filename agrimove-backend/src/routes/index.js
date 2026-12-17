'use strict';

const { Router } = require('express');

// ─── Sprint 3 ─────────────────────────────────────────────────────────────────
const authRoutes = require('../modules/auth/auth.routes');

// ─── Sprint 4 ─────────────────────────────────────────────────────────────────
const userRoutes = require('../modules/users/user.routes');
const { router: logisticsRouter, adminRouter: logisticsAdminRouter } = require('../modules/logistics/logisticsProvider.routes');
const { router: driverRouter, providerDriverRouter } = require('../modules/drivers/driver.routes');
const { router: vehicleRouter, providerVehicleRouter } = require('../modules/vehicles/vehicle.routes');

// ─── Sprint 5 ─────────────────────────────────────────────────────────────────
const cropRoutes           = require('../modules/crops/crop.routes');
const transportRequestRoutes = require('../modules/transportRequests/transportRequest.routes');
const matchingRoutes       = require('../modules/matching/matching.routes');
const bookingRoutes        = require('../modules/bookings/booking.routes');
const tripRoutes           = require('../modules/trips/trip.routes');
const evaluationRoutes     = require('../modules/evaluation/evaluation.routes');
const auditLogRoutes       = require('../modules/auditlog/auditlog.routes');
const {
  router:                  quotationRoutes,
  providerQuotationRouter,
  requestQuotationRouter,
} = require('../modules/quotations/quotation.routes');

// ─── Phase 2 ──────────────────────────────────────────────────────────────────
const trackingRoutes = require('../modules/tracking/tracking.routes');
const invoiceRoutes = require('../modules/invoices/invoice.routes');
const analyticsRoutes = require('../modules/analytics/analytics.routes');
const { router: pricingRoutes } = require('../modules/pricing/pricing.routes');

const router = Router();

// ─── API Info ─────────────────────────────────────────────────────────────────
router.get('/', (_req, res) => {
  res.json({
    success: true,
    name:    'AgriMove API',
    version: 'v1',
    modules: {
      auth:             '/api/v1/auth',
      users:            '/api/v1/users',
      logistics:        '/api/v1/logistics-providers',
      drivers:          '/api/v1/drivers',
      vehicles:         '/api/v1/vehicles',
      crops:            '/api/v1/crops',
      transportRequests:'/api/v1/transport-requests',
      matching:         '/api/v1/matching/requests/:requestId?mode=MULTIFACTOR|NEAREST|CHEAPEST',
      bookings:         '/api/v1/bookings',
      trips:            '/api/v1/trips',
      evaluation:       '/api/v1/evaluation',
      quotations:       '/api/v1/quotations',
      tracking:         '/api/v1/tracking',
      invoices:         '/api/v1/invoices',
      analytics:        '/api/v1/admin/analytics/summary',
      pricing:          '/api/v1/admin/pricing/rules',
    },
    // Sprint-grouped alias — used by test-sprint4.js
    sprints: {
      sprint4: {
        users:            '/api/v1/users',
        logisticsProviders: '/api/v1/logistics-providers',
        drivers:          '/api/v1/drivers',
        vehicles:         '/api/v1/vehicles',
      },
    },
    timestamp: new Date().toISOString(),
  });
});

// ─── Auth ─────────────────────────────────────────────────────────────────────
router.use('/auth', authRoutes);

// ─── Users ────────────────────────────────────────────────────────────────────
router.use('/users', userRoutes);

// ─── Logistics Providers ──────────────────────────────────────────────────────
router.use('/logistics-providers', logisticsRouter);
router.use('/admin/logistics-providers', logisticsAdminRouter);

// ─── Drivers & Vehicles ───────────────────────────────────────────────────────
router.use('/drivers', driverRouter);
router.use('/vehicles', vehicleRouter);
router.use('/providers/me/drivers', providerDriverRouter);
router.use('/providers/me/vehicles', providerVehicleRouter);

// ─── Sprint 5: Agricultural workflow ─────────────────────────────────────────
router.use('/crops', cropRoutes);
router.use('/transport-requests', transportRequestRoutes);
router.use('/matching', matchingRoutes);
router.use('/bookings', bookingRoutes);
router.use('/trips', tripRoutes);
router.use('/evaluation', evaluationRoutes);
router.use('/admin/audit-logs', auditLogRoutes);

// ─── Sprint 5: Quotations ─────────────────────────────────────────────────────
router.use('/quotations',                                           quotationRoutes);
router.use('/providers/me/quotations',                             providerQuotationRouter);
router.use('/transport-requests/:transportRequestId/quotations',   requestQuotationRouter);

// ─── Phase 2: Tracking ────────────────────────────────────────────────────────
router.use('/tracking', trackingRoutes);

// Admin analytics and invoicing
router.use('/invoices', invoiceRoutes);
router.use('/admin/analytics', analyticsRoutes);

// ─── Phase 5: Adaptive pricing (admin configuration) ─────────────────────────
router.use('/admin/pricing', pricingRoutes);

module.exports = router;
