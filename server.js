// DocChase server. Node.js standard library only.
// Run: node server.js   (PORT env var optional, default 3000)
// Request handling lives in app.js; this file creates the HTTP server
// and starts the reminder/recurrence worker.
const http = require('node:http');
const { handleRequest } = require('./app');
const { startWorker } = require('./reminders');
const config = require('./config');

const PORT = process.env.PORT || 3000;

const server = http.createServer(handleRequest);

server.listen(PORT, () => {
  console.log(`${config.PRODUCT_NAME} running at http://localhost:${PORT}`);
  startWorker();
});
