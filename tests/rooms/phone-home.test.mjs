import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {resetPhoneHome} from '../../public/city/interior/room-phone.js';
test('home restores core actions without clearing optional form values',()=>{
 const details=[{open:true},{open:true}].map(d=>({...d,removeAttribute(key){assert.equal(key,'open');this.open=false;}}));
 const viewport={scrollTop:430},title={focus(options){this.options=options;}},selectedSeat={value:'kept-seat'},draft={value:'kept-draft'};
 const phone={querySelectorAll(selector){assert.equal(selector,'details[open]');return details.filter(d=>d.open);},querySelector(selector){return {'.rp-viewport':viewport,'#roomPhoneTitle':title}[selector];}};
 resetPhoneHome(phone);assert.equal(viewport.scrollTop,0);assert.ok(details.every(d=>!d.open));assert.deepEqual(title.options,{preventScroll:true});
 assert.equal(selectedSeat.value,'kept-seat');assert.equal(draft.value,'kept-draft');
 resetPhoneHome(phone);assert.equal(viewport.scrollTop,0);
});
test('reopen and homebar use the same presentation-only reset',()=>{
 const source=fs.readFileSync(new URL('../../public/city/interior/room-phone.js',import.meta.url),'utf8');
 const open=source.slice(source.indexOf('function open(){'),source.indexOf("phone.querySelector('#rpSeatGo').onclick"));
 assert.match(open,/phone.hidden=false/);assert.match(open,/resetPhoneHome\(phone\)/);
 assert.match(source,/rp-homebar'\).onclick=\(\)=>resetPhoneHome\(phone\)/);
});
