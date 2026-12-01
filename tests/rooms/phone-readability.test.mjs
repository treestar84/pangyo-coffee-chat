import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const css=fs.readFileSync(new URL('../../public/city/interior/room-phone.css',import.meta.url),'utf8');
test('core participation and privacy notes use readable text and multiline layout',()=>{
 assert.match(css,/\.rp-primary-action small\{font-size:13px;line-height:1\.6;/);
 assert.match(css,/\.rp-presence small\{font-size:13px;line-height:1\.6;/);
 assert.match(css,/\.rp-primary-action small\{[^}]*white-space:normal/);
 assert.match(css,/\.rp-presence strong,\.room-phone \.rp-presence small\{[^}]*white-space:normal/);
});
test('narrow menu retains icon size and wraps long guidance inside scrollable viewport',()=>{
 assert.match(css,/\.rp-primary-action>svg\{flex-shrink:0\}/);
 assert.match(css,/\.rp-primary-action strong,\.room-phone \.rp-primary-action small,\.room-phone \.rp-presence\{overflow-wrap:anywhere\}/);
 assert.match(css,/\.rp-primary-action>span:nth-child\(2\)\{flex:1;min-width:0\}/);
 assert.match(css,/\.rp-viewport\{[^}]*min-height:0;overflow:auto/);
});

test('nonshrinking selector targets the actual primary icon markup',()=>{const source=fs.readFileSync(new URL('../../public/city/interior/room-phone.js',import.meta.url),'utf8');assert.match(source,/b.className='rp-primary-action';b.dataset.rp=key;b.innerHTML=`<svg/);});
