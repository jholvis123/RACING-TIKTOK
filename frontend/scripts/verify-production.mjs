// Comprueba que el paquete de producción no contiene los datos de demostración.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DIST = 'dist/frontend/browser';
const FORBIDDEN = ['dev-player-', 'demo_'];

const bundles = readdirSync(DIST, { recursive: true }).filter((file) => file.endsWith('.js'));
if (bundles.length === 0) {
  throw new Error(`No hay paquetes en ${DIST}. Ejecuta antes "npm run build".`);
}
const leaks = bundles.flatMap((file) => {
  const code = readFileSync(join(DIST, file), 'utf8');
  return FORBIDDEN.filter((mark) => code.includes(mark)).map((mark) => `${file}: ${mark}`);
});
if (leaks.length > 0) {
  console.error('Datos de desarrollo en producción:\n' + leaks.join('\n'));
  process.exit(1);
}
console.log(`Correcto: ${bundles.length} paquetes sin datos de desarrollo.`);
