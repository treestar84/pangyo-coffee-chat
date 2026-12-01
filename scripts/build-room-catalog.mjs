import fs from 'node:fs';
const data=JSON.parse(fs.readFileSync('public/city/cafes/cafes.json','utf8'));
const cafes=data.cafes.map(({key,name,area,address,brand})=>({key,name,area,address,brand}));
if(cafes.length!==data.meta.count||new Set(cafes.map(c=>c.key)).size!==cafes.length)throw new Error('Review changed canonical cafe coverage before rebuilding');
fs.writeFileSync('public/city/interior/cafes.json',JSON.stringify({version:1,cafes}));
console.log(`Built ${cafes.length} room labels without image, coordinate, or private data.`);
