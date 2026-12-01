// Produce a local-only actual-client fixture outside public/.
// Serve this output under /__v14qa/ on a server also serving public/ at /.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../',import.meta.url));
const out=path.resolve(process.argv[2]||'/tmp/pangyo-dense-chat-fixture');
const production=path.join(root,'public');
if(out===production||out.startsWith(production+path.sep))throw new Error('QA output must stay outside public/. Mount it only in a local QA server.');
const fixtures=path.join(root,'tests/rooms/fixtures');
const [html,mock,harness]=await Promise.all([
 fs.readFile(path.join(root,'public/city/interior/index.html'),'utf8'),
 fs.readFile(path.join(fixtures,'dense-chat-mock.js'),'utf8'),
 fs.readFile(path.join(fixtures,'dense-chat-qa.html'),'utf8')
]);
// A real same-origin document is required: srcdoc rejects the client's
// canonical history.replaceState and incorrectly becomes a catalog failure.
const room=html.replace('<head>','<head><base href="/city/interior/"><script>'+mock.replaceAll('</script','<\\/script')+'</script>');
await fs.mkdir(out,{recursive:true});
await Promise.all([fs.writeFile(path.join(out,'room.html'),room),fs.writeFile(path.join(out,'chat.html'),harness)]);
console.log('Local-only mock fixture generated at '+out+'; mount as /__v14qa/ and open /__v14qa/chat.html.');
