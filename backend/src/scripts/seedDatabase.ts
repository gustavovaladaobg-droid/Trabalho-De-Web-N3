import { AppConfig } from '../config/AppConfig';
import { DatabaseConnection } from '../config/DatabaseConnection';

/**
 * DatabaseSeeder: cria o banco (se necessário) e aplica o script.sql.
 *   npm run seed            -> reaplica a carga inicial completa
 *   npm run seed:if-needed  -> aplica somente se o esquema ainda não existir
 */
class DatabaseSeeder {
  constructor(private readonly db: DatabaseConnection) {}

  async run(somenteSeNecessario: boolean): Promise<void> {
    const bancoCriado = await this.db.ensureDatabaseExists();
    if (bancoCriado) {
      console.log(`[seed] Banco "${this.db.databaseName}" criado.`);
    }
    if (somenteSeNecessario && (await this.db.isSchemaInitialized())) {
      console.log('[seed] Esquema já inicializado. Nenhuma alteração feita.');
      return;
    }
    const caminho = AppConfig.sqlScriptPath;
    console.log(`[seed] Aplicando ${caminho} ...`);
    await this.db.executeSqlScript(caminho);
    const totais = await this.db.query<{ cenarios: number; talhoes: number; contagens: number }>(
      `SELECT (SELECT COUNT(*) FROM cenarios_analiticos)::int AS cenarios,
              (SELECT COUNT(*) FROM talhoes)::int AS talhoes,
              (SELECT COUNT(*) FROM contagens_fase)::int AS contagens`,
    );
    console.log('[seed] Carga concluída:', totais.rows[0]);
  }
}

const seeder = new DatabaseSeeder(DatabaseConnection.getInstance());
seeder
  .run(process.argv.includes('--if-needed'))
  .then(() => DatabaseConnection.getInstance().close())
  .catch(async (error: Error) => {
    console.error('[seed] Falha:', error.message);
    await DatabaseConnection.getInstance().close().catch(() => undefined);
    process.exit(1);
  });
