/**
 * supertest escucha en `::` pero se conecta a `127.0.0.1`. En macOS otro proceso
 * puede tener ese puerto en `127.0.0.1` y se queda con la petición: la prueba
 * recibe su 401/404 y falla al azar. Aquí se escucha donde se conecta.
 */
import type { Server } from 'node:http';
import Test from 'supertest/lib/test.js';

type EndCallback = (error: unknown, response: unknown) => void;
interface PatchedTest {
  url: string;
  _server?: Server;
  serverAddress(app: Server, path: string): string;
  end(fn?: EndCallback): unknown;
}

const proto = (Test as unknown as { prototype: PatchedTest }).prototype;
const originalEnd = proto.end;

proto.serverAddress = function (app, path) {
  if (!app.address()) this._server = app.listen(0, '127.0.0.1');
  // El puerto aún no existe: `end` lo sustituye cuando el servidor escucha.
  return `http://127.0.0.1:0${path}`;
};

proto.end = function (fn) {
  const server = this._server;
  const send = () => {
    const address = server?.address();
    if (address && typeof address === 'object') this.url = this.url.replace('127.0.0.1:0', `127.0.0.1:${address.port}`);
    originalEnd.call(this, fn);
  };
  if (server && !server.listening) server.once('listening', send);
  else send();
  return this;
};
