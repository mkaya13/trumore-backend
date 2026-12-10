import { mkdir,writeFile } from 'fs/promises'; import { readdir } from 'fs/promises';
mkdir('data',{recursive:true}).then(()=>writeFile('data/.migrations-applied','001_initial_schema\n')).then(()=>console.log('Local persistence ready. Supabase users should run supabase/migrations/001_initial_schema.sql.'));
