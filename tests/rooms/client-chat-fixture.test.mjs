import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../',import.meta.url));
const script=path.join(root,'scripts/qa/prepare-dense-chat-fixture.mjs');
test('actual-client QA fixture uses a same-origin document, never srcdoc',async()=>{
 const out=await fs.mkdtemp(path.join(os.tmpdir(),'chat-fixture-test-'));
 try{execFileSync(process.execPath,[script,out]);const room=await fs.readFile(path.join(out,'room.html'),'utf8'),harness=await fs.readFile(path.join(out,'chat.html'),'utf8');assert.match(room,/<base href="\/city\/interior\/">/);assert.match(room,/window.fetch=async/);assert.match(room,/room-client.js/);assert.match(harness,/frame.src='\.\/room.html'/);assert.doesNotMatch(harness,/frame.srcdoc/);assert.match(harness,/Mock feed is capped at 80/);}finally{await fs.rm(out,{recursive:true,force:true});}
});
test('fixture generator rejects production public output',()=>{assert.throws(()=>execFileSync(process.execPath,[script,path.join(root,'public/__should-never-exist')],{stdio:'pipe'}),/QA output must stay outside public/);});
