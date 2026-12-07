import assert from 'node:assert/strict';
import http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { attachWsUpgradeRouter } from '../services/ws_upgrade_router.js';

const server = http.createServer();
const live = new WebSocketServer({ noServer: true });
const room = new WebSocketServer({ noServer: true });

live.on('connection', (ws) => ws.send('live'));
room.on('connection', (ws) => ws.send('room'));

attachWsUpgradeRouter(server, {
  '/ws/live-call': live,
  '/ws/room': room,
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();

function firstMessage(path) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`);
    const timer = setTimeout(() => {
      ws.terminate();
      reject(new Error(`timeout for ${path}`));
    }, 5000);
    ws.on('message', (data) => {
      clearTimeout(timer);
      ws.close();
      resolve(data.toString());
    });
    ws.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

assert.equal(await firstMessage('/ws/live-call'), 'live');
assert.equal(await firstMessage('/ws/room'), 'room');
await assert.rejects(firstMessage('/ws/unknown'), /404/);

await new Promise((resolve) => server.close(resolve));
console.log('websocket upgrade routing checks passed');
