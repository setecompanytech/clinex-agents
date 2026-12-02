// Gera src/crm/v2/html.ts a partir de src/crm/v2/operacao.html (a tela nova do CRM, branch feat/crm-novo-layout).
// O HTML vai embutido como string para a função da Vercel não depender de arquivo solto. Rodar depois de editar o HTML:
//   node scripts/gerar-crm-v2.mjs
import fs from 'node:fs';
const html = fs.readFileSync('src/crm/v2/operacao.html', 'utf8');
fs.writeFileSync('src/crm/v2/html.ts', `// GERADO por scripts/gerar-crm-v2.mjs a partir de operacao.html: não editar à mão.\nexport const HTML_V2: string = ${JSON.stringify(html)};\n`);
console.log('html.ts gerado:', (html.length / 1024).toFixed(0), 'KB');
