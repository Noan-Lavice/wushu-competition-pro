import { applyMigrations, createPrismaClient, seedDatabase, stripPrismaParams } from '@wcp/database';
import pg from 'pg';

/**
 * Outil appelé par l'installateur Windows (initialiser.ps1), jamais par
 * l'utilisateur. Les mots de passe arrivent par variables d'environnement,
 * jamais sur la ligne de commande.
 *
 *   node dist/cli/installation.js initialiser
 *     WCP_PG_SUPERUSER_URL  connexion du superutilisateur PostgreSQL (base « postgres »)
 *     DATABASE_URL          connexion de l'application (utilisateur et base à créer)
 *     ADMIN_INITIAL_PASSWORD mot de passe initial du compte « admin »
 */

function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

function quoteLiteral(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

async function prepareDatabase(superuserUrl: string, databaseUrl: string): Promise<{ roleCreated: boolean; databaseCreated: boolean }> {
  const app = new URL(stripPrismaParams(databaseUrl));
  const role = decodeURIComponent(app.username);
  const password = decodeURIComponent(app.password);
  const database = decodeURIComponent(app.pathname.replace(/^\//, ''));
  if (!role || !password || !database) throw new Error('DATABASE_URL incomplète (utilisateur, mot de passe, base)');

  const admin = new pg.Client({ connectionString: superuserUrl });
  await admin.connect();
  try {
    const roleExists = (await admin.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [role])).rowCount ?? 0;
    // CREATE/ALTER ROLE n'acceptent pas de paramètre : littéral échappé.
    if (roleExists === 0) {
      await admin.query(`CREATE ROLE ${quoteIdent(role)} LOGIN CREATEDB PASSWORD ${quoteLiteral(password)}`);
    } else {
      await admin.query(`ALTER ROLE ${quoteIdent(role)} LOGIN CREATEDB PASSWORD ${quoteLiteral(password)}`);
    }
    const dbExists = (await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [database])).rowCount ?? 0;
    if (dbExists === 0) {
      await admin.query(`CREATE DATABASE ${quoteIdent(database)} OWNER ${quoteIdent(role)} ENCODING 'UTF8' TEMPLATE template0`);
    }
    return { roleCreated: roleExists === 0, databaseCreated: dbExists === 0 };
  } finally {
    await admin.end();
  }
}

async function main(): Promise<void> {
  const command = process.argv[2];
  if (command !== 'initialiser') {
    console.error('Usage : node dist/cli/installation.js initialiser');
    process.exit(2);
  }
  const superuserUrl = process.env.WCP_PG_SUPERUSER_URL;
  const databaseUrl = process.env.DATABASE_URL;
  if (!superuserUrl || !databaseUrl) throw new Error('WCP_PG_SUPERUSER_URL et DATABASE_URL sont requis');

  const prepared = await prepareDatabase(superuserUrl, databaseUrl);
  console.log(`Base : utilisateur ${prepared.roleCreated ? 'créé' : 'déjà présent'}, base ${prepared.databaseCreated ? 'créée' : 'déjà présente'}.`);
  const migrations = await applyMigrations(databaseUrl, { log: (message) => console.log(message) });
  console.log(`Schéma : ${migrations.status.latestApplied} (${migrations.applied.length} migration(s) appliquée(s)).`);
  const prisma = createPrismaClient({ url: databaseUrl });
  try {
    const seed = await seedDatabase(prisma, {
      adminUsername: 'admin',
      adminPassword: process.env.ADMIN_INITIAL_PASSWORD || undefined,
    });
    console.log(
      seed.admin.created
        ? `Compte administrateur « ${seed.admin.username} » créé (mot de passe à changer à la première connexion).`
        : `Compte administrateur : ${seed.admin.reason}`,
    );
    // Ligne lue par initialiser.ps1 : le mot de passe n'est affiché que s'il a servi.
    console.log(`ADMIN_CREE=${seed.admin.created ? 'oui' : 'non'}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(`ERREUR : ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
