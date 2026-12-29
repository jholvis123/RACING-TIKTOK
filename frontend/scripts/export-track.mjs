// Genera los datos del circuito que usa el backend. La geometría solo se define en circuit.ts.
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';

const TARGET = '../backend/src/Racing.WebApi/tracks.json';
const SAMPLE_METERS = 4;

const { outputFiles } = await build({
  entryPoints: ['src/app/game/track/circuit.ts'],
  bundle: true,
  format: 'esm',
  write: false,
});
const url = 'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64');
const { CIRCUITS, createCircuit } = await import(url);
const tracks = CIRCUITS.map(({ id, name }) => {
  const track = createCircuit(id);
  const samples = Math.round(track.length / SAMPLE_METERS);
  const curvature = Array.from(
    { length: samples },
    (_, i) => +track.curvatureAt((i / samples) * track.length).toFixed(6),
  );
  return { id, name, length: +track.length.toFixed(3), curvature };
});
const json = JSON.stringify(tracks) + '\n';

if (process.argv.includes('--check')) {
  if (readFileSync(TARGET, 'utf8') !== json) {
    console.error('El circuito cambió: ejecuta "npm run track:export".');
    process.exit(1);
  }
  console.log('Correcto: el backend usa el circuito actual.');
} else {
  writeFileSync(TARGET, json);
  for (const { name, length, curvature } of tracks) {
    const radius = 1 / Math.max(...curvature.map(Math.abs));
    console.log(`${name}: ${length.toFixed(0)} m, curva más cerrada ${radius.toFixed(0)} m de radio.`);
  }
}
