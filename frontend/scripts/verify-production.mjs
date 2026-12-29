// Comprueba que el paquete de producción no contiene las herramientas de desarrollo. El simulador del
// panel sí está: el servidor lo rechaza salvo que se pida con Racing:Simulator y la clave de administración.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DIST = '../backend/src/Racing.WebApi/wwwroot';
const FORBIDDEN = ['JOIN_AGAIN'];

const bundles = readdirSync(DIST, { recursive: true }).filter((file) => file.endsWith('.js'));
if (bundles.length === 0) {
  throw new Error(`No hay paquetes en ${DIST}. Ejecuta antes "npm run build".`);
}
const leaks = bundles.flatMap((file) => {
  const code = readFileSync(join(DIST, file), 'utf8');
  return FORBIDDEN.filter((mark) => code.includes(mark)).map((mark) => `${file}: ${mark}`);
});
if (leaks.length > 0) {
  console.error('Código de desarrollo en producción:\n' + leaks.join('\n'));
  process.exit(1);
}
console.log(`Correcto: ${bundles.length} paquetes sin código de desarrollo.`);
