// Mide el servidor con público ficticio que entra por el Bridge, como en un LIVE. No lo uses durante uno.
//   RACING_URL, RACING_BRIDGE_KEY y RACING_ADMIN_KEY indican el servidor y sus claves.
//   node scripts/load-test.mjs [RACING|ZOMBIES|ARENA] [participantes...]
import { HubConnectionBuilder, LogLevel } from '@microsoft/signalr';

const { RACING_URL = 'http://localhost:5080', RACING_BRIDGE_KEY, RACING_ADMIN_KEY } = process.env;
if (!RACING_BRIDGE_KEY || !RACING_ADMIN_KEY) {
  throw new Error('Faltan RACING_BRIDGE_KEY y RACING_ADMIN_KEY.');
}
const [game = 'ZOMBIES', ...sizes] = process.argv.slice(2);
const CROWDS = sizes.length ? sizes.map(Number) : [1, 10, 25, 50, 100, 200, ...(game === 'RACING' ? [] : [500])];
/** Máximo de sucesos que admite una llamada. */
const MAX_BATCH = 200;
const SECONDS = 6;
const BATCHES_PER_SECOND = 10;
const SESSION = '/sessions/principal';
const ORDERS = {
  RACING: ['turbo', 'escudo', 'salto', 'izquierda', 'derecha', 'reparar'],
  ZOMBIES: ['atacar', 'recoger', 'curar', 'rescatar', 'correr', 'reparar', 'izquierda'],
  ARENA: ['correr', 'atacar', 'saltar', 'defender', 'curar', 'esconderse'],
}[game];

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const percentile = (values, p) =>
  values.length ? values.toSorted((a, b) => a - b)[Math.floor((values.length - 1) * p)] : NaN;

async function call(key, path, method = 'GET', body) {
  const response = await fetch(RACING_URL + path, {
    method,
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
  }
  return response.status === 204 ? null : response.json();
}
const admin = (path, method, body) => call(RACING_ADMIN_KEY, `/api/admin${path}`, method, body);

let sequence = Date.now();
const event = (person, type, extra = {}) => ({
  eventId: `carga-${sequence++}`,
  provider: 'carga',
  type,
  userId: `carga-${person}`,
  username: `demo_${`${person}`.padStart(3, '0')}`,
  timestamp: new Date().toISOString(),
  ...extra,
});

const connection = new HubConnectionBuilder()
  .withUrl(`${RACING_URL}/hubs/racing`, { accessTokenFactory: () => RACING_ADMIN_KEY })
  .configureLogging(LogLevel.Error)
  .build();
let gaps = [];
let bytes = 0;
let last = 0;
const heard = (snapshot) => {
  const now = performance.now();
  if (last) gaps.push(now - last);
  last = now;
  bytes = Math.max(bytes, JSON.stringify(snapshot).length);
};
connection.on('ArcadeUpdated', heard);
connection.on('RaceUpdated', heard);
for (const name of [
  'StageUpdated',
  'PlayerJoined',
  'PlayerBoosted',
  'RaceStarted',
  'RaceFinished',
  'LeaderboardUpdated',
]) {
  connection.on(name, () => {});
}
const watch = async () => {
  await connection.start();
  await connection.invoke('WatchStage', 'principal');
};
await watch();
await admin(`${SESSION}/select`, 'POST', { game: game === 'RACING' ? 'ARENA' : 'RACING' });
await admin(`${SESSION}/select`, 'POST', { game });

const rows = [];
let joined = 0;
for (const crowd of CROWDS) {
  const newcomers = Array.from({ length: crowd - joined }, (_, i) => event(joined + i + 1, 'JOIN'));
  joined = Math.max(joined, crowd);
  for (let i = 0; i < newcomers.length; i += MAX_BATCH) {
    const group = newcomers.slice(i, i + MAX_BATCH);
    await call(RACING_BRIDGE_KEY, `/api${SESSION}/events`, 'POST', group);
  }
  const { status } = await admin(SESSION);
  if (status === 'WAITING' || status === 'COUNTDOWN') await admin(`${SESSION}/start`, 'POST');
  await sleep(500);

  const before = await admin('/server');
  const startedAt = performance.now();
  [gaps, bytes, last] = [[], 0, 0];
  const latencies = [];
  let sent = 0;
  let repeated = 0;
  let previous = [];
  while (performance.now() - startedAt < SECONDS * 1000) {
    const tick = performance.now();
    // Cada persona escribe, da «me gusta» o regala una vez por segundo de media.
    const batch = Array.from({ length: Math.ceil(crowd / BATCHES_PER_SECOND) }, () => {
      const person = 1 + Math.floor(Math.random() * crowd);
      const dice = Math.random();
      return dice < 0.4
        ? event(person, 'COMMENT', { comment: ORDERS[Math.floor(Math.random() * ORDERS.length)] })
        : dice < 0.95
          ? event(person, 'LIKE', { likes: 5 })
          : event(person, 'GIFT', { gift: { id: '5655', name: 'Rosa', diamonds: 1, count: 1 } });
    });
    // Uno de cada diez lotes repite el anterior, como al recuperar la conexión.
    const again = Math.random() < 0.1 ? previous : [];
    await call(
      RACING_BRIDGE_KEY,
      `/api${SESSION}/events`,
      'POST',
      [...batch, ...again].slice(0, MAX_BATCH),
    );
    latencies.push(performance.now() - tick);
    sent += batch.length + again.length;
    repeated += again.length;
    previous = batch;
    await sleep(Math.max(0, 1000 / BATCHES_PER_SECOND - (performance.now() - tick)));
  }
  const elapsed = (performance.now() - startedAt) / 1000;
  const after = await admin('/server');
  const ignored = after.live.duplicates - before.live.duplicates;
  rows.push({
    participantes: crowd,
    'sucesos/s': Math.round(sent / elapsed),
    'repetidos ignorados': `${ignored} de ${repeated}`,
    'envío p50/p95 ms': `${percentile(latencies, 0.5).toFixed(1)} / ${percentile(latencies, 0.95).toFixed(1)}`,
    'paso del motor ms': after.live.stepMs,
    'estado cada ms p50/p99': `${percentile(gaps, 0.5).toFixed(0)} / ${percentile(gaps, 0.99).toFixed(0)}`,
    'estado KB': (bytes / 1024).toFixed(1),
    'CPU % de un núcleo': Math.round(((after.cpuSeconds - before.cpuSeconds) / elapsed) * 100),
    'RAM MB': after.memoryMb,
  });
}
console.log(game);
console.table(rows);

let recovered = 0;
for (let i = 0; i < 5; i++) {
  await connection.stop();
  last = 0;
  gaps = [];
  await watch();
  for (let wait = 0; wait < 20 && !last; wait++) await sleep(50);
  recovered += last ? 1 : 0;
}
console.log(`Reconexiones de la pantalla que vuelven a recibir el estado: ${recovered} de 5`);
await connection.stop();
