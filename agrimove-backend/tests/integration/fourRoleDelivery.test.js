'use strict';

const request = require('supertest');
const app = require('../../src/app');
const seed = require('../../scripts/seed_four_roles');
const { pgPool } = require('../../src/config/postgres');
const { WORKFLOW_STAGE_TO_TRIP_STATUS } = require('../../src/constants/tripWorkflow.constants');

test('four mobile logins, produce, matching, quote, dispatch, disruption and atomic driver delivery', async () => {
  await seed();
  await seed();
  const tokens = {};
  async function call(role, method, path, body, expected) {
    let req = request(app)[method]('/api/v1' + path);
    if (role) req = req.set('Authorization', 'Bearer ' + tokens[role]);
    if (body) req = req.send(body);
    const result = await req;
    if (expected ? !expected.includes(result.status) : !result.ok)
      throw Error(method+' '+path+' '+result.status+' '+JSON.stringify(result.body).slice(0,500));
    return result.body.data;
  }
  for (const [index,role] of [[1,'ADMIN'],[2,'FARMER'],[3,'AGENT'],[4,'DRIVER'],[6,'RELIEF']]) {
    const login = await call(null,'post','/auth/login',{phone:'900000000'+index,password:'Password123!'});
    expect(login.user.role).toBe(role === 'RELIEF' ? 'DRIVER' : role);
    tokens[role] = login.accessToken;
  }
  const tomatoCatalog = await call('FARMER','get','/crops?search=Tomato&isActive=true');
  const tomato = tomatoCatalog.data.find((crop) => crop.name === 'Tomato');
  if (!tomato) throw Error('Active Tomato crop is missing from catalogue');
  const makeListing = async (quantityKg) => (await call('FARMER','post','/crops/listings',{
    cropId:tomato.id,cropType:'Tomato',quantityKg,askingPricePerKg:30,location:'Kolar',harvestDate:new Date().toISOString()
  })).listing;
  const makeRequest = async (listing, quantityTonnes, unit='TONNE', preferredVehicleType) =>
    (await call('FARMER','post','/transport-requests',{
      cropId:listing.cropId,cropListingId:listing.id,quantityTonnes,unit,
      pickupLocation:{address:'Kolar'},destination:{address:'Bengaluru'},
      ...(preferredVehicleType ? {preferredVehicleType} : {}),
      requestedPickupTime:new Date(Date.now()+3600000).toISOString(),
      deliveryDeadline:new Date(Date.now()+172800000).toISOString()
    })).request;

  const kgLoad = await makeRequest(await makeListing(1000),500,'KG');
  expect(kgLoad.quantityTonnes).toBe(0.5);
  const quintalLoad = await makeRequest(await makeListing(1000),2,'QUINTAL');
  expect(quintalLoad.quantityTonnes).toBe(0.2);

  const exactLoad = await makeRequest(await makeListing(3000),3,'TONNE','TRUCK');
  await call('FARMER','post','/transport-requests/'+exactLoad.id+'/submit');
  const exactMatches = await call('FARMER','get','/matching/requests/'+exactLoad.id);
  expect(exactMatches.recommendations.length).toBe(2);
  expect(exactMatches.recommendations.every((item) => item.capacity.weightTons >= 3)).toBe(true);

  const fallbackLoad = await makeRequest(
    await makeListing(1000),0.5,'TONNE','REFRIGERATED_TRUCK');
  await call('FARMER','post','/transport-requests/'+fallbackLoad.id+'/submit');
  const fallbackMatches = await call('FARMER','get','/matching/requests/'+fallbackLoad.id);
  expect(fallbackMatches.recommendations.length).toBeGreaterThan(0);
  expect(fallbackMatches.recommendations.every((item) => item.vehicleType === 'TRUCK')).toBe(true);

  const oversizedLoad = await makeRequest(await makeListing(4000),4,'TONNE','TRUCK');
  await call('FARMER','post','/transport-requests/'+oversizedLoad.id+'/submit');
  for (let retry=0; retry<2; retry++) {
    const noMatches = await call('FARMER','get','/matching/requests/'+oversizedLoad.id);
    expect(noMatches.recommendations).toHaveLength(0);
  }
  expect((await pgPool.query('SELECT status,matching_results FROM transport_requests WHERE id=$1',
    [oversizedLoad.id])).rows[0]).toMatchObject({status:'OPEN',matching_results:[]});
  await call('FARMER','post','/transport-requests/'+oversizedLoad.id+'/cancel',{reason:'No suitable capacity'});

  const partialListing = await makeListing(1000);
  const partialLoad = await makeRequest(partialListing,0.4);
  await call('FARMER','post','/transport-requests/'+partialLoad.id+'/submit');
  let stock = (await pgPool.query('SELECT quantity_kg::float AS kg,status FROM farmer_crop_listings WHERE id=$1',
    [partialListing.id])).rows[0];
  expect(stock).toEqual({kg:600,status:'AVAILABLE'});
  await call('FARMER','post','/transport-requests/'+partialLoad.id+'/cancel',{reason:'Farmer cancelled'});
  stock = (await pgPool.query('SELECT quantity_kg::float AS kg,status FROM farmer_crop_listings WHERE id=$1',
    [partialListing.id])).rows[0];
  expect(stock).toEqual({kg:1000,status:'AVAILABLE'});

  const raceListing = await makeListing(500);
  const raceLoads = await Promise.all([
    makeRequest(raceListing,0.4),
    makeRequest(raceListing,0.4),
  ]);
  const submitResults = await Promise.all(raceLoads.map((load) => request(app)
    .post('/api/v1/transport-requests/'+load.id+'/submit')
    .set('Authorization','Bearer '+tokens.FARMER)));
  expect(submitResults.map((result) => result.status).sort()).toEqual([200,409]);
  stock = (await pgPool.query('SELECT quantity_kg::float AS kg,status FROM farmer_crop_listings WHERE id=$1',
    [raceListing.id])).rows[0];
  expect(stock).toEqual({kg:100,status:'AVAILABLE'});
  const winner = raceLoads[submitResults.findIndex((result) => result.status===200)];
  await call('FARMER','post','/transport-requests/'+winner.id+'/cancel',{reason:'Release race reservation'});
  stock = (await pgPool.query('SELECT quantity_kg::float AS kg,status FROM farmer_crop_listings WHERE id=$1',
    [raceListing.id])).rows[0];
  expect(stock).toEqual({kg:500,status:'AVAILABLE'});
  await call('DRIVER','post','/trips/00000000-0000-4000-8000-000000000000/confirm-delivery',{},[404]);
  const {listing} = await call('FARMER','post','/crops/listings',{
    cropId:tomato.id,cropType:'Tomato', quantityKg:500, askingPricePerKg:30, location:'Kolar', harvestDate:new Date().toISOString()
  });
  const {request: load} = await call('FARMER','post','/transport-requests',{
    cropId:listing.cropId,cropListingId:listing.id,quantityTonnes:0.5,pickupLocation:{address:'Kolar'},
    destination:{address:'Bengaluru'},preferredVehicleType:'TRUCK',
    requestedPickupTime:new Date(Date.now()+3600000).toISOString(),
    deliveryDeadline:new Date(Date.now()+172800000).toISOString()
  });
  await call('FARMER','post','/transport-requests/'+load.id+'/submit');
  const {recommendations} = await call('FARMER','get','/matching/requests/'+load.id);
  expect(recommendations.length).toBe(2);
  expect(recommendations[0].estimatedCost).toBeGreaterThan(0);
  const {quotation} = await call('AGENT','post','/quotations',{
    transportRequestId:load.id,proposedPrice:2400,vehicleId:recommendations[0].vehicleId
  });
  await call('FARMER','get','/quotations/'+quotation.id);
  expect(JSON.stringify(await call('FARMER','get','/quotations'))).toContain(quotation.id);
  expect(JSON.stringify(await call('AGENT','get','/transport-requests'))).toContain(load.id);
  await call('FARMER','patch','/quotations/'+quotation.id+'/status',{status:'ACCEPTED'});
  const rows = async (sql,params=[]) => (await pgPool.query(sql,params)).rows;
  const bookings = await rows('SELECT * FROM bookings WHERE request_id=$1',[load.id]);
  expect(bookings).toHaveLength(1);
  const b = bookings[0];
  expect(b.status).toBe('CONFIRMED');
  await call('FARMER','post','/bookings',{requestId:load.id,vehicleId:recommendations[0].vehicleId},[409,422]);
  const fleet = await rows(`SELECT v.id AS "vehicleId",d.id AS "driverId",u.phone FROM vehicles v
    JOIN drivers d ON d.id=v.assigned_driver_id JOIN users u ON u.id=d.user_id ORDER BY u.phone`);
  expect(fleet).toHaveLength(2);
  const pair = ({vehicleId,driverId}) => ({vehicleId,driverId});
  const ops = '/bookings/'+b.id+'/operations';
  const {tripId} = await call('AGENT','post',ops,{action:'dispatch',...pair(fleet[0])});
  await call('AGENT','post',ops,{action:'dispatch',...pair(fleet[0])},[409]);
  await call('DRIVER','get','/trips/'+tripId);
  await call('RELIEF','get','/trips/'+tripId,null,[403]);
  const path = '/trips/'+tripId+'/status';
  const proof = {status:'DELIVERED',workflowStage:'DELIVERED',deliveredQuantityKg:498,
    notes:'Delivered 25 crates',proofUrl:'https://example.org/signed.pdf'};
  await call('DRIVER','patch',path,proof,[422]);
  let driver = 'DRIVER';
  for (const [workflowStage,status] of Object.entries(WORKFLOW_STAGE_TO_TRIP_STATUS).slice(1,7)) {
    await call(driver,'patch',path,{workflowStage,status});
    if (workflowStage==='IN_TRANSIT') {
      await call(driver,'post','/tracking',{tripId,eventType:'LOCATION_UPDATE',location:{latitude:13,longitude:77.6}});
      await call('AGENT','post',ops,{tripId,action:'delay',minutes:30,notes:'Traffic'});
      await call('AGENT','post',ops,{tripId,action:'breakdown',notes:'Flat tyre'});
      await call('AGENT','post',ops,{tripId,action:'reassign',...pair(fleet[1])});
      driver = 'RELIEF';
    }
  }
  for (const role of ['FARMER','ADMIN','AGENT','DRIVER']) await call(role,'patch',path,proof,[403]);
  await call(driver,'patch',path,{...proof,deliveredQuantityKg:600},[422]);
  expect((await rows('SELECT availability FROM drivers WHERE id=$1',[fleet[1].driverId]))[0].availability).toBe('ON_TRIP');
  const results = await Promise.all([1,2].map(()=>request(app).patch('/api/v1'+path)
    .set('Authorization','Bearer '+tokens.RELIEF).send(proof)));
  expect(results.map(r=>r.status).sort()).toEqual([200,409]);
  await call(driver,'patch',path,proof,[409]);
  const final = await rows(`SELECT t.status, t.delivered_quantity_kg::float AS kg,t.delivery_proof_url AS proof,
    t.delivery_confirmed_by=d.user_id AS signed,t.delivered_at IS NOT NULL AS timed,
    b.status AS booking,r.status AS shipment,d.total_trips,d.availability,v.status AS vehicle,
    i.status AS invoice,i.total_amount::float AS amount
    FROM trips t JOIN bookings b ON b.id=t.booking_id JOIN drivers d ON d.id=t.driver_id
    JOIN vehicles v ON v.id=t.vehicle_id JOIN transport_requests r ON r.id=t.request_id
    JOIN invoices i ON i.booking_id=b.id WHERE t.id=$1`,[tripId]);
  expect(final).toEqual([{status:'DELIVERED',kg:498,proof:proof.proofUrl,signed:true,timed:true,
    booking:'COMPLETED',shipment:'DELIVERED',total_trips:1,availability:'AVAILABLE',vehicle:'AVAILABLE',
    invoice:'ISSUED',amount:2400}]);
  for (const role of ['FARMER','AGENT','ADMIN','RELIEF'])
    expect(JSON.stringify(await call(role,'get','/trips'))).toContain(tripId);
  expect((await rows('SELECT status FROM farmer_crop_listings WHERE id=$1',[listing.id]))[0].status).toBe('SOLD');
  await call('ADMIN','get','/admin/analytics/summary');
  await call('AGENT','get','/bookings/operations');
  expect(JSON.stringify(await call('FARMER','get','/invoices'))).toContain('INV-');
  expect(JSON.stringify(await call('AGENT','get','/invoices'))).toContain('INV-');
  expect(JSON.stringify(await call('ADMIN','get','/tracking?eventType=EXCEPTION'))).toContain('Reassigned');
  await call('ADMIN','get','/admin/audit-logs');
  // Compare two simultaneous direct bookings for one request.
  const fresh = async (kg) => {
    const {listing:lot}=await call('FARMER','post','/crops/listings',{
      cropId:tomato.id,cropType:'Tomato',quantityKg:kg,askingPricePerKg:30,location:'Kolar',harvestDate:new Date().toISOString()});
    const {request:r}=await call('FARMER','post','/transport-requests',{
      cropId:lot.cropId,cropListingId:lot.id,quantityTonnes:kg/1000,
      pickupLocation:{address:'Kolar'},destination:{address:'Bengaluru'},
      requestedPickupTime:new Date(Date.now()+3600000).toISOString(),
      deliveryDeadline:new Date(Date.now()+172800000).toISOString()});
    await call('FARMER','post','/transport-requests/'+r.id+'/submit');
    return r.id;
  };
  const heavy=await fresh(4000);
  await call('FARMER','post','/bookings',{requestId:heavy,vehicleId:fleet[1].vehicleId},[422]);
  const direct=await fresh(500);
  await call('FARMER','get','/matching/requests/'+direct);
  const attempts=await Promise.all([1,2].map(()=>request(app).post('/api/v1/bookings')
    .set('Authorization','Bearer '+tokens.FARMER).send({requestId:direct,vehicleId:fleet[1].vehicleId})));
  expect(attempts.filter(a=>a.status===201)).toHaveLength(1);
  expect([409,422]).toContain(attempts.find(a=>a.status!==201).status);
  const directBooking=attempts.find(a=>a.status===201).body.data.booking;
  expect(directBooking.estimatedCost).toBeGreaterThan(0);
  await call('AGENT','post','/bookings/'+directBooking.id+'/confirm');
  const bcrypt = require('bcryptjs');
  const user = (await rows(`INSERT INTO users(full_name,role,status,email,phone,is_email_verified,password_hash)
    VALUES('New Operator','FARMER','ACTIVE','operator@agrimove.example','9000000007',true,$1) RETURNING id`,
  [await bcrypt.hash('Driver123!', 6)]))[0];
  const pathRole='/users/'+user.id+'/role';
  await call('AGENT','patch',pathRole,{role:'DRIVER'},[403]);
  await call('ADMIN','patch',pathRole,{role:'ADMIN'},[400]);
  await call('ADMIN','patch',pathRole,{role:'DRIVER'});
  const eligible = await call('AGENT','get','/drivers/eligible?phone=+91%209000000007');
  expect(eligible.driver.id).toBe(user.id);
  expect(eligible.driver.fullName).toBe('New Operator');
  await call('FARMER','get','/drivers/eligible?phone=9000000007',undefined,[403]);
  const {invitation}=await call('AGENT','post','/drivers',{userId:eligible.driver.id,licenseNumber:'KA0120201234567',
    licenseType:'HMV',licenseExpiry:new Date(Date.now()+3e10).toISOString()});
  await call('AGENT','get','/drivers/eligible?phone=9000000007');
  await call('AGENT','post','/drivers',{userId:eligible.driver.id,licenseNumber:'KA0120201234567',
    licenseType:'HMV',licenseExpiry:new Date(Date.now()+3e10).toISOString()},[409]);
  expect((await rows('SELECT id FROM drivers WHERE user_id=$1',[user.id]))).toHaveLength(0);
  const invitedLogin=await request(app).post('/api/v1/auth/login').send({phone:'9000000007',password:'Driver123!'});
  expect(invitedLogin.status).toBe(200);
  tokens.NEW_DRIVER=invitedLogin.body.data.accessToken;
  const invitations=await call('NEW_DRIVER','get','/drivers/me/provider-invitations');
  expect(invitations.invitations.map(i=>i.id)).toContain(invitation.id);
  await call('DRIVER','post',`/drivers/me/provider-invitations/${invitation.id}/accept`,{},[404]);
  const accepted=await call('NEW_DRIVER','post',`/drivers/me/provider-invitations/${invitation.id}/accept`,{});
  const member=(await rows('SELECT id FROM drivers WHERE user_id=$1',[user.id]))[0];
  expect(accepted.outcome).toBe('ACCEPTED');
  await call('FARMER','get','/drivers/'+member.id,undefined,[403]);
  expect((await call('AGENT','get','/drivers/'+member.id)).driver.id).toBe(member.id);
  expect((await call('AGENT','get','/drivers/eligible?phone=9000000007')).driver).toBeNull();
  await call('AGENT','patch','/drivers/'+member.id+'/verify',{},[403]);
  await call('ADMIN','patch','/drivers/'+member.id+'/verify',{});
  await call('ADMIN','patch',pathRole,{role:'AGENT'},[409]);
  const {vehicle}=await call('AGENT','post','/vehicles',{vehicleType:'TRUCK',make:'Tata',model:'407',
    year:2024,registrationNumber:'KA07XZ1024',capacity:{weightTons:3}});
  const assign='/vehicles/'+vehicle.id+'/assign-driver/'+member.id;
  await call('FARMER','post',assign,{},[403]);
  const unpairedRequest=await fresh(500);
  const {booking:reservedBooking}=await call('FARMER','post','/bookings',
    {requestId:unpairedRequest,vehicleId:vehicle.id});
  await call('AGENT','post','/bookings/'+reservedBooking.id+'/confirm');
  await call('AGENT','post',assign,{});
  const {tripId:reservedTrip}=await call('AGENT','post','/bookings/'+reservedBooking.id+'/operations',
    {action:'dispatch',vehicleId:vehicle.id,driverId:member.id});
  expect((await rows('SELECT status FROM trips WHERE id=$1',[reservedTrip]))[0].status).toBe('ASSIGNED');
  await call('AGENT','post',assign,{},[409]);
  const declineUser=(await rows(`INSERT INTO users(full_name,role,status,email,phone,is_email_verified,password_hash)
    VALUES('Declining Driver','DRIVER','ACTIVE','decline@agrimove.example','9000000008',true,$1) RETURNING id`,
  [await bcrypt.hash('Driver123!',6)]))[0];
  const declineMatch=await call('AGENT','get','/drivers/eligible?phone=9000000008');
  expect(declineMatch.driver.id).toBe(declineUser.id);
  const declinedInvitation=await call('AGENT','post','/drivers',{userId:declineMatch.driver.id,
    licenseNumber:'KA0120201234568',licenseType:'HMV',licenseExpiry:new Date(Date.now()+3e10).toISOString()});
  const decliningLogin=await request(app).post('/api/v1/auth/login').send({phone:'9000000008',password:'Driver123!'});
  tokens.DECLINING_DRIVER=decliningLogin.body.data.accessToken;
  const declineList=await call('DECLINING_DRIVER','get','/drivers/me/provider-invitations');
  const declineId=declinedInvitation.invitation.id;
  expect(declineList.invitations.map(i=>i.id)).toContain(declineId);
  const declined=await call('DECLINING_DRIVER','post',`/drivers/me/provider-invitations/${declineId}/decline`,{});
  expect(declined.outcome).toBe('DECLINED');
  expect((await rows('SELECT id FROM drivers WHERE user_id=$1',[declineUser.id]))).toHaveLength(0);
  const newAgent=(await rows(`INSERT INTO users(full_name,role,status,email,phone,is_email_verified,password_hash)
    VALUES('New Agent','AGENT','ACTIVE','new.agent@agrimove.example','9000000009',true,$1) RETURNING id`,
  [await bcrypt.hash('Agent123!',6)]))[0];
  const newAgentLogin=await request(app).post('/api/v1/auth/login').send({phone:'9000000009',password:'Agent123!'});
  tokens.NEW_AGENT=newAgentLogin.body.data.accessToken;
  const application=await call('NEW_AGENT','post','/logistics-providers',{
    providerType:'FLEET_OPERATOR',companyName:'New Agent Fleet',ownerName:'New Agent',
    contactEmail:'new.agent@agrimove.example',contactPhone:'9000000009',serviceZones:['Kolar','Bengaluru']});
  expect(application.provider.verificationStatus).toBe('PENDING');
  expect(application.provider.isActive).toBe(false);
  await call('NEW_AGENT','get','/bookings/operations',undefined,[403]);
  await call('FARMER','post','/transport-requests',{cropId:listing.cropId,cropListingId:listing.id,
    quantityTonnes:0.6,pickupLocation:{address:'Kolar'},destination:{address:'Bengaluru'},
    requestedPickupTime:new Date(Date.now()+3600000).toISOString(),
    deliveryDeadline:new Date(Date.now()+172800000).toISOString()},[422]);
  const rejectListing=await makeListing(1000);
  const rejectRequest=await makeRequest(rejectListing,0.5);
  await call('FARMER','post','/transport-requests/'+rejectRequest.id+'/submit');
  await call('FARMER','post','/transport-requests/'+rejectRequest.id+'/reject',{},[403]);
  const rejection=await call('AGENT','post','/transport-requests/'+rejectRequest.id+'/reject',
    {reason:'Provider capacity unavailable'});
  expect(rejection.decision.status).toBe('REJECTED');
  expect((await call('FARMER','get','/transport-requests/'+rejectRequest.id)).request.status).toBe('OPEN');
  expect(JSON.stringify(await call('AGENT','get','/transport-requests'))).not.toContain(rejectRequest.id);
  await call('AGENT','post','/transport-requests/'+rejectRequest.id+'/reject',{},[409]);
  await call('AGENT','post','/quotations',{transportRequestId:rejectRequest.id,proposedPrice:1500},[409]);
  const rejectionRows=await rows(`SELECT request_id,provider_id,reason FROM provider_request_rejections
    WHERE request_id=$1`,[rejectRequest.id]);
  expect(rejectionRows).toHaveLength(1);
  expect(rejectionRows[0].provider_id).toBe((await rows(
    'SELECT id FROM logistics_providers WHERE user_id=$1',[(await rows(
      "SELECT id FROM users WHERE email='agent@agrimove.example'")).at(0).id])).at(0).id);
  expect(rejectionRows[0].reason).toBe('Provider capacity unavailable');
},60000);

test('retired identities remain stored without login, registration or admin visibility', async () => {
  const bcrypt = require('bcryptjs');
  const password = 'Example123!';
  const phone = '9888877766';
  const email = 'historical@agrimove.example';
  const payload = { phone, password, email, fullName: 'Historical Account', role: 'BUYER' };
  const registration = await request(app).post('/api/v1/auth/register').send(payload);
  expect([400,422]).toContain(registration.status);
  await pgPool.query(`INSERT INTO users(full_name,role,status,email,phone,is_email_verified,password_hash)
    VALUES('Historical Account','BUYER','ACTIVE',$1,$2,true,$3)`,[email,phone,await bcrypt.hash(password,6)]);
  const result = await request(app).post('/api/v1/auth/login').send({ phone, password });
  expect(result.status).toBe(401);
  const users = require('../../src/db/repositories/user.repository');
  expect((await users.listUsers({search:email})).data).toHaveLength(0);
  expect((await pgPool.query('SELECT id FROM users WHERE email=$1',[email])).rowCount).toBe(1);
});
