'use strict';
const { execSync } = require('child_process');
const files = [
  'tests/setup/globalSetup.js',
  'tests/setup/jest.setup.js',
  'tests/setup/globalTeardown.js',
  'tests/helpers/auth.helper.js',
  'tests/helpers/db.helper.js',
  'tests/helpers/fixtures.js',
  'tests/integration/auth.test.js',
  'tests/integration/health.test.js',
  'tests/security/idor.test.js',
  'tests/security/injection.test.js',
  'tests/unit/vehicleModel.test.js',
  'tests/unit/tokenUtils.test.js',
  'src/config/socket.js',
  'src/middlewares/requestId.middleware.js',
  'src/modules/logistics/logisticsProvider.service.js',
  'src/modules/logistics/logisticsProvider.controller.js',
  'src/modules/vehicles/vehicle.model.js',
  'src/modules/auth/auth.service.js',
  'src/middlewares/authenticate.middleware.js',
  'src/middlewares/errorHandler.middleware.js',
  'src/app.js',
  'server.js',
];
let errors = 0;
files.forEach(f => {
  try {
    execSync(`node -c "${f}"`, { stdio: 'pipe' });
    console.log('OK:', f);
  } catch (e) {
    console.error('FAIL:', f, e.stderr.toString());
    errors++;
  }
});
console.log('\n' + (errors ? `${errors} SYNTAX ERRORS` : 'ALL SYNTAX OK'));
process.exit(errors ? 1 : 0);
