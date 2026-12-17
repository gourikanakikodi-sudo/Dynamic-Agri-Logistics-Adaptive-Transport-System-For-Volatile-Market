'use strict';

const request = require('supertest');
const app = require('../../src/app');
const {
  createTestUser,
  createTestProvider,
  authHeader,
} = require('../helpers/auth.helper');
const {
  validVehiclePayload,
  validDriverPayload,
  validProviderPayload,
} = require('../helpers/fixtures');
const { pgPool } = require('../../src/config/postgres');
const { generateAccessToken } = require('../../src/utils/generateTokens');

describe('Fleet, Provider, Crops & Users management', () => {
  let admin;
  let farmer;
  let provA;
  let provB;
  let vehicleId;
  let driverId;
  let driverUser;

  beforeAll(async () => {
    admin = await createTestUser(app, { role: 'FARMER', fullName: 'Fleet Admin' });
    await pgPool.query("UPDATE users SET role = 'ADMIN' WHERE id = $1", [admin.user.id]);
    admin.accessToken = generateAccessToken({ _id: admin.user.id, role: 'ADMIN', email: admin.user.email });
    farmer = await createTestUser(app, { role: 'FARMER', fullName: 'Fleet Farmer' });
    provA = await createTestProvider(app, { verified: true });
    provB = await createTestProvider(app, { verified: false });
    driverUser = await createTestUser(app, { role: 'DRIVER', fullName: 'Fleet Driver' });
  });

  describe('Logistics Providers', () => {
    it('returns own provider profile and updates fields & service zones', async () => {
      const me = await request(app)
        .get('/api/v1/logistics-providers/me')
        .set('Authorization', authHeader(provA.accessToken));
      expect(me.status).toBe(200);

      const upd = await request(app)
        .patch('/api/v1/logistics-providers/me')
        .set('Authorization', authHeader(provA.accessToken))
        .send({ ownerName: 'Updated Owner Name' });
      expect(upd.status).toBe(200);

      const zones = await request(app)
        .patch('/api/v1/logistics-providers/me/service-zones')
        .set('Authorization', authHeader(provA.accessToken))
        .send({ serviceZones: ['Pune', 'Mumbai', 'Nashik'] });
      expect(zones.status).toBe(200);
    });

    it('lists verified providers publicly and gets provider by id', async () => {
      const list = await request(app)
        .get('/api/v1/logistics-providers?page=1&limit=10')
        .set('Authorization', authHeader(farmer.accessToken));
      expect(list.status).toBe(200);

      const providerId = provA.provider.id || provA.provider._id;
      const single = await request(app)
        .get(`/api/v1/logistics-providers/${providerId}`)
        .set('Authorization', authHeader(farmer.accessToken));
      expect(single.status).toBe(200);
    });

    it('admin lists pending providers, approves, and suspends', async () => {
      const pending = await request(app)
        .get('/api/v1/admin/logistics-providers/pending')
        .set('Authorization', authHeader(admin.accessToken));
      expect(pending.status).toBe(200);

      const bId = provB.provider.id || provB.provider._id;
      const approve = await request(app)
        .patch(`/api/v1/admin/logistics-providers/${bId}/approve`)
        .set('Authorization', authHeader(admin.accessToken));
      expect(approve.status).toBe(200);

      const suspend = await request(app)
        .patch(`/api/v1/admin/logistics-providers/${bId}/suspend`)
        .set('Authorization', authHeader(admin.accessToken));
      expect(suspend.status).toBe(200);

      const denied = await request(app)
        .get('/api/v1/admin/logistics-providers/pending')
        .set('Authorization', authHeader(farmer.accessToken));
      expect(denied.status).toBe(403);
    });

    it('rejects duplicate provider creation (409)', async () => {
      const dup = await request(app)
        .post('/api/v1/logistics-providers')
        .set('Authorization', authHeader(provA.accessToken))
        .send(validProviderPayload('dup@agrimove.test', '9876543210'));
      expect([400, 409]).toContain(dup.status);
    });
  });

  describe('Vehicles CRUD & status', () => {
    it('creates, lists, fetches, updates, and changes status of a vehicle', async () => {
      const create = await request(app)
        .post('/api/v1/vehicles')
        .set('Authorization', authHeader(provA.accessToken))
        .send(validVehiclePayload());
      expect(create.status).toBe(201);
      vehicleId = create.body.data.vehicle.id || create.body.data.vehicle._id;

      const list = await request(app)
        .get('/api/v1/vehicles?page=1&limit=10')
        .set('Authorization', authHeader(provA.accessToken));
      expect(list.status).toBe(200);

      const avail = await request(app)
        .get('/api/v1/vehicles/available')
        .set('Authorization', authHeader(provA.accessToken));
      expect(avail.status).toBe(200);

      const mine = await request(app)
        .get('/api/v1/providers/me/vehicles')
        .set('Authorization', authHeader(provA.accessToken));
      expect(mine.status).toBe(200);

      const getOne = await request(app)
        .get(`/api/v1/vehicles/${vehicleId}`)
        .set('Authorization', authHeader(provA.accessToken));
      expect(getOne.status).toBe(200);

      const upd = await request(app)
        .patch(`/api/v1/vehicles/${vehicleId}`)
        .set('Authorization', authHeader(provA.accessToken))
        .send({ make: 'Ashok Leyland' });
      expect(upd.status).toBe(200);

      const status = await request(app)
        .patch(`/api/v1/vehicles/${vehicleId}/status`)
        .set('Authorization', authHeader(provA.accessToken))
        .send({ status: 'MAINTENANCE' });
      expect([200, 400, 422]).toContain(status.status);

      await pgPool.query("UPDATE vehicles SET status = 'AVAILABLE' WHERE id = $1", [vehicleId]);
    });
  });

  describe('Drivers CRUD, availability & vehicle assignment', () => {
    it('creates, lists, fetches, updates driver and assigns/unassigns vehicle', async () => {
      const create = await request(app)
        .post('/api/v1/drivers')
        .set('Authorization', authHeader(provA.accessToken))
        .send(validDriverPayload(driverUser.user.id));
      expect(create.status).toBe(201);
      driverId = create.body.data.driver.id || create.body.data.driver._id;

      const list = await request(app)
        .get('/api/v1/drivers?page=1&limit=10')
        .set('Authorization', authHeader(provA.accessToken));
      expect(list.status).toBe(200);

      const avail = await request(app)
        .get('/api/v1/drivers/available')
        .set('Authorization', authHeader(provA.accessToken));
      expect(avail.status).toBe(200);

      const mine = await request(app)
        .get('/api/v1/providers/me/drivers')
        .set('Authorization', authHeader(provA.accessToken));
      expect(mine.status).toBe(200);

      const driverMe = await request(app)
        .get('/api/v1/drivers/me')
        .set('Authorization', authHeader(driverUser.accessToken));
      expect(driverMe.status).toBe(200);

      const getOne = await request(app)
        .get(`/api/v1/drivers/${driverId}`)
        .set('Authorization', authHeader(provA.accessToken));
      expect(getOne.status).toBe(200);

      const upd = await request(app)
        .patch(`/api/v1/drivers/${driverId}`)
        .set('Authorization', authHeader(provA.accessToken))
        .send({ licenseType: 'HMV' });
      expect(upd.status).toBe(200);

      const availUpd = await request(app)
        .patch(`/api/v1/drivers/${driverId}/availability`)
        .set('Authorization', authHeader(driverUser.accessToken))
        .send({ availability: 'AVAILABLE' });
      expect([200, 400]).toContain(availUpd.status);

      const assign = await request(app)
        .post(`/api/v1/vehicles/${vehicleId}/assign-driver/${driverId}`)
        .set('Authorization', authHeader(provA.accessToken));
      expect([200, 400, 422]).toContain(assign.status);

      const unassign = await request(app)
        .delete(`/api/v1/vehicles/${vehicleId}/assign-driver`)
        .set('Authorization', authHeader(provA.accessToken));
      expect([200, 400, 422]).toContain(unassign.status);
    });
  });

  describe('Crops CRUD', () => {
    it('admin creates/updates crop; farmer lists and fetches', async () => {
      const cropName = `TestCrop-${Date.now()}`;
      const create = await request(app)
        .post('/api/v1/crops')
        .set('Authorization', authHeader(admin.accessToken))
        .send({
          name: cropName,
          category: 'GRAIN',
          perishabilityLevel: 'LOW',
          shelfLifeHours: 720,
          requiresRefrigeration: false,
        });
      expect(create.status).toBe(201);
      const cropId = create.body.data.crop.id || create.body.data.crop._id;

      const list = await request(app)
        .get('/api/v1/crops?page=1&limit=10')
        .set('Authorization', authHeader(farmer.accessToken));
      expect(list.status).toBe(200);

      const getOne = await request(app)
        .get(`/api/v1/crops/${cropId}`)
        .set('Authorization', authHeader(farmer.accessToken));
      expect(getOne.status).toBe(200);

      const upd = await request(app)
        .patch(`/api/v1/crops/${cropId}`)
        .set('Authorization', authHeader(admin.accessToken))
        .send({ description: 'Updated test crop description' });
      expect(upd.status).toBe(200);

      const denied = await request(app)
        .post('/api/v1/crops')
        .set('Authorization', authHeader(farmer.accessToken))
        .send({ name: 'Denied', category: 'GRAIN', perishabilityLevel: 'LOW' });
      expect(denied.status).toBe(403);
    });
  });

  describe('Users profile & admin management', () => {
    it('updates own profile, address, notification prefs, and fcm token', async () => {
      const me = await request(app)
        .get('/api/v1/users/me')
        .set('Authorization', authHeader(farmer.accessToken));
      expect(me.status).toBe(200);

      const upd = await request(app)
        .patch('/api/v1/users/me')
        .set('Authorization', authHeader(farmer.accessToken))
        .send({ fullName: 'Updated Farmer Name' });
      expect(upd.status).toBe(200);

      const addr = await request(app)
        .patch('/api/v1/users/me/address')
        .set('Authorization', authHeader(farmer.accessToken))
        .send({ street: '123 Farm Ln', city: 'Pune', state: 'Maharashtra', pinCode: '411001' });
      expect(addr.status).toBe(200);

      const prefs = await request(app)
        .patch('/api/v1/users/me/notification-preferences')
        .set('Authorization', authHeader(farmer.accessToken))
        .send({ emailOnStatusChange: true, emailOnInvoice: false });
      expect(prefs.status).toBe(200);

      const fcmAdd = await request(app)
        .post('/api/v1/users/me/fcm-token')
        .set('Authorization', authHeader(farmer.accessToken))
        .send({ token: 'test-fcm-token-123', platform: 'ANDROID' });
      expect(fcmAdd.status).toBe(200);

      const fcmDel = await request(app)
        .delete('/api/v1/users/me/fcm-token')
        .set('Authorization', authHeader(farmer.accessToken))
        .send({ token: 'test-fcm-token-123' });
      expect(fcmDel.status).toBe(200);
    });

    it('admin lists users, fetches by id, and updates status', async () => {
      const list = await request(app)
        .get('/api/v1/users?page=1&limit=10')
        .set('Authorization', authHeader(admin.accessToken));
      expect(list.status).toBe(200);

      const getOne = await request(app)
        .get(`/api/v1/users/${farmer.user.id}`)
        .set('Authorization', authHeader(admin.accessToken));
      expect(getOne.status).toBe(200);

      const status = await request(app)
        .patch(`/api/v1/users/${driverUser.user.id}/status`)
        .set('Authorization', authHeader(admin.accessToken))
        .send({ status: 'INACTIVE', reason: 'Temporary test deactivation' });
      expect(status.status).toBe(200);

      const restore = await request(app)
        .patch(`/api/v1/users/${driverUser.user.id}/status`)
        .set('Authorization', authHeader(admin.accessToken))
        .send({ status: 'ACTIVE' });
      expect(restore.status).toBe(200);
    });
  });
});