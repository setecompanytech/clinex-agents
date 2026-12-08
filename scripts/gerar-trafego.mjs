// Gera src/trafego/cliente.gerado.ts a partir de src/trafego/cliente.js (a tela Automações de tráfego da V2).
// Vai embutido como string para a função da Vercel não depender de arquivo solto. Rodar depois de editar:
//   node scripts/gerar-trafego.mjs
import fs from 'node:fs';
const js = fs.readFileSync('src/trafego/cliente.js', 'utf8');
new Function(js); // erro de sintaxe aparece aqui, não no navegador
fs.writeFileSync('src/trafego/cliente.gerado.ts', `// GERADO por scripts/gerar-trafego.mjs a partir de cliente.js: não editar à mão.\nexport const clienteTrafego: string = ${JSON.stringify(js)};\n`);
console.log('cliente.gerado.ts:', (js.length / 1024).toFixed(0), 'KB');
