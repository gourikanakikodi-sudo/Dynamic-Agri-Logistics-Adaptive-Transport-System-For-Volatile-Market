$ErrorActionPreference = 'Stop'
Set-Location "c:\MyProjects\My_Projects\AgriMove AI\agrimove-backend"
$env:NODE_ENV = 'test'
node server.js
