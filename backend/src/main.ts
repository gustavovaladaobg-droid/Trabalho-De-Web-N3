import 'reflect-metadata';
import { AppServer } from './AppServer';

new AppServer().start().catch((error: Error & { code?: string }) => {
  console.error('[main] Falha ao iniciar a API:', error.message);
  if (['ECONNREFUSED', '28P01', '3D000', 'ENOTFOUND'].includes(error.code ?? '')) {
    console.error('[main] Verifique se o PostgreSQL está rodando e as variáveis PGHOST/PGUSER/PGPASSWORD em backend/.env.');
  }
  process.exit(1);
});
