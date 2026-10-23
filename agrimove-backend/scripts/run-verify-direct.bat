@echo off
cd /d "c:\MyProjects\My_Projects\AgriMove AI\agrimove-backend"
call node scripts/seed-test-users.js
set V5D_ADMIN_EMAIL=adm5dstatic@v.test
set V5D_ADMIN_PASSWORD=TestPass5D1
set V5D_LP_EMAIL=lp5dstatic@v.test
set V5D_LP_PASSWORD=TestPass5D1
set V5D_DRIVER_EMAIL=dr5dstatic@v.test
set V5D_FARMER_EMAIL=fr5dstatic@v.test
set V5D_FARMER_PASSWORD=TestPass5D1
node verify-step-5d.js
