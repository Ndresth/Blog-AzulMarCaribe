// Calcula la huella de un correo de admin para src/config/site.js (ADMIN_HASHES).
// Uso: npm run admin:hash -- correo@gmail.com
import { createHash } from 'node:crypto';

const SAL = 'azulmarcaribe:admin:';
const correos = process.argv.slice(2);
if (!correos.length) {
  console.error('Uso: npm run admin:hash -- correo@gmail.com');
  process.exit(1);
}
for (const c of correos) {
  const h = createHash('sha256').update(SAL + c.trim().toLowerCase()).digest('hex');
  console.log(`'${h}', // ${c.trim().toLowerCase().replace(/^(.).*(@.*)$/, '$1***$2')}`);
}
