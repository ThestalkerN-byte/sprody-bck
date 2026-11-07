// Crea una cuenta SADMIN (superadmin) en la base configurada en .env.
// Uso (requiere `npm run build` antes):
//   SADMIN_NAME=... SADMIN_LASTNAME=... SADMIN_EMAIL=... SADMIN_PASSWORD=... \
//   SADMIN_COUNTRY=... SADMIN_PROVINCE=... SADMIN_CITY=... \
//   node scripts/create-sadmin.mjs
// Los datos llegan por variables de entorno para no dejar la contraseña en ningún archivo.
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { LibraryGeoRepository } from '../dist/infrastructure/geo/library-geo.repository.js';
import { Argon2PasswordHasher } from '../dist/infrastructure/security/argon2-password-hasher.js';
import { passwordPolicyError } from '../dist/domain/auth/password-policy.js';

const env = (key) => (process.env[key] ?? '').trim();
const required = ['NAME', 'LASTNAME', 'EMAIL', 'PASSWORD', 'COUNTRY', 'PROVINCE', 'CITY'];
const missing = required.filter((key) => !env(`SADMIN_${key}`));
if (missing.length > 0) {
  fail(`Faltan variables: ${missing.map((key) => `SADMIN_${key}`).join(', ')}`);
}

const email = env('SADMIN_EMAIL').toLowerCase();
const password = process.env.SADMIN_PASSWORD;
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('El correo no es válido');
const policy = passwordPolicyError(password);
if (policy) fail(policy);

const geo = new LibraryGeoRepository();
const country = pick(await geo.listCountries(), env('SADMIN_COUNTRY'), 'país');
const province = pick(await geo.listProvinces(country.id), env('SADMIN_PROVINCE'), 'provincia');
const city = pick(await geo.listCities(country.id, province.id), env('SADMIN_CITY'), 'ciudad');
if (!(await geo.locationExists(country.id, province.id, city.id))) fail('La ubicación no es válida');

const db = new pg.Client({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
});
await db.connect();
try {
  const exists = await db.query('SELECT 1 FROM usuarios WHERE lower(email) = $1', [email]);
  if (exists.rowCount > 0) fail(`Ya existe un usuario con el correo ${email}; no se modificó nada`);
  const role = await db.query(`SELECT id FROM roles WHERE nombre = 'SADMIN'`);
  if (role.rowCount === 0) fail('No existe el rol SADMIN: cargá database/schema.sql primero');

  const passwordHash = await new Argon2PasswordHasher().hash(password);
  await db.query('BEGIN');
  const user = await db.query(
    `INSERT INTO usuarios (id, email, password_hash, nombre, apellido, pais_id, provincia_id, ciudad_id, activo, debe_cambiar_password, password_actualizado_en)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true, false, now())
     RETURNING id`,
    [randomUUID(), email, passwordHash, env('SADMIN_NAME'), env('SADMIN_LASTNAME'), country.id, province.id, city.id],
  );
  await db.query('INSERT INTO usuario_roles (usuario_id, rol_id) VALUES ($1, $2)', [user.rows[0].id, role.rows[0].id]);
  await db.query('COMMIT');
  console.log(`SADMIN creado: ${email} (id ${user.rows[0].id})`);
  console.log(`Ubicación: ${country.name} / ${province.name} / ${city.name}`);
  console.log(`Base: ${process.env.DB_NAME}`);
} catch (error) {
  await db.query('ROLLBACK').catch(() => {});
  throw error;
} finally {
  await db.end();
}

function norm(value) {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

function pick(places, wanted, label) {
  const target = norm(wanted);
  const exact = places.filter((place) => norm(place.name) === target);
  if (exact.length === 1) return exact[0];
  const partial = places.filter((place) => norm(place.name).includes(target));
  if (exact.length === 0 && partial.length === 1) return partial[0];
  const options = (exact.length > 0 ? exact : partial).slice(0, 8).map((place) => `${place.name} (${place.id})`);
  fail(
    options.length === 0
      ? `No encontré ${label} "${wanted}"`
      : `${label} "${wanted}" es ambiguo: ${options.join(', ')}`,
  );
}

function fail(message) {
  console.error(`Error: ${message}`);
  process.exit(1);
}
