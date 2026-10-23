'use strict';
const { execSync } = require('child_process');
const path = require('path');
const fs   = require('fs');

const dirs = [
  'src/modules/crops',
  'src/modules/transportRequests',
  'src/modules/matching',
  'src/modules/matching/scoring',
  'src/modules/bookings',
  'src/modules/trips',
  'src/constants',
  'src/routes',
  'src/utils',
];

let errors = 0;
for (const dir of dirs) {
  const full = path.join(__dirname, dir);
  if (!fs.existsSync(full)) { continue; }
  const files = fs.readdirSync(full).filter((f) => f.endsWith('.js'));
  for (const f of files) {
    const fp = path.join(full, f);
    try {
      execSync(`node -c "${fp}"`, { stdio: 'pipe' });
      console.log('OK:', dir + '/' + f);
    } catch (e) {
      console.error('FAIL:', dir + '/' + f, '-', e.stderr.toString().trim());
      errors++;
    }
  }
}
console.log(errors ? `\n${errors} SYNTAX ERRORS` : '\nALL SYNTAX OK');
process.exit(errors ? 1 : 0);
