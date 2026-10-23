$ErrorActionPreference = 'Stop'
Set-Location "c:\MyProjects\My_Projects\AgriMove AI\agrimove-backend"
$env:V5D_ADMIN_EMAIL    = 'adm5dstatic@v.test'
$env:V5D_ADMIN_PASSWORD = 'TestPass5D1'
$env:V5D_LP_EMAIL       = 'lp5dstatic@v.test'
$env:V5D_LP_PASSWORD    = 'TestPass5D1'
$env:V5D_DRIVER_EMAIL   = 'dr5dstatic@v.test'
$env:V5D_FARMER_EMAIL   = 'fr5dstatic@v.test'
$env:V5D_FARMER_PASSWORD= 'TestPass5D1'
node scripts/run-verify-direct.js
