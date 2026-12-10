// Gera src/gestao-trafego/cliente.gerado.ts juntando src/gestao-trafego/cliente/*.js EM ORDEM (00-base ... 99-fim): os arquivos são
// pedaços de uma função só (o 00 abre e o 99 fecha), então só valem juntos. Vai embutido como string para a função da Vercel não
// depender de arquivo solto. Rodar depois de editar:   node scripts/gerar-gestao-trafego.mjs
import fs from 'node:fs';
const dir = 'src/gestao-trafego/cliente/';
const arquivos = fs.readdirSync(dir).filter((f) => f.endsWith('.js')).sort();
const js = arquivos.map((f) => `/* ---- ${f} ---- */\n${fs.readFileSync(dir + f, 'utf8')}`).join('\n');
new Function(js); // erro de sintaxe aparece aqui, não no navegador
fs.writeFileSync('src/gestao-trafego/cliente.gerado.ts', `// GERADO por scripts/gerar-gestao-trafego.mjs a partir de cliente/*.js: não editar à mão.\nexport const clienteGestaoTrafego: string = ${JSON.stringify(js)};\n`);
console.log('cliente.gerado.ts:', arquivos.length, 'arquivos,', (js.length / 1024).toFixed(0), 'KB');
