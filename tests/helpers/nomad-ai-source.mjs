// Reúne os fragmentos na ordem oficial para os testes analisarem o código executado no jogo.
import fs from 'node:fs';
const names=JSON.parse(fs.readFileSync('js/entities/nomad-ai/parts.json','utf8'));
export const source=names.map(name=>fs.readFileSync('js/entities/nomad-ai/'+name,'utf8')).join('\n');
