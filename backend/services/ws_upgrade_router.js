/**
 * Routes WebSocket upgrades by exact pathname.
 *
 * Two `new WebSocketServer({ server, path })` instances cannot share one HTTP
 * server: the first instance aborts every non-matching upgrade with HTTP 400
 * before the second instance sees it. Create both servers with
 * `noServer: true` and pass them here instead.
 */
export function attachWsUpgradeRouter(server, routes) {
  const onUpgrade = (request, socket, head) => {
    let pathname = '';
    try {
      pathname = new URL(request.url || '', 'http://localhost').pathname;
    } catch {
      socket.destroy();
      return;
    }

    const target = routes[pathname];
    if (!target) {
      socket.write(
        'HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n'
      );
      socket.destroy();
      return;
    }

    target.handleUpgrade(request, socket, head, (ws) => {
      target.emit('connection', ws, request);
    });
  };

  server.on('upgrade', onUpgrade);
  return () => server.off('upgrade', onUpgrade);
}
