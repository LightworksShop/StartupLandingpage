import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {importDemo} from '../../../scripts/demos.mjs';

const source=dirname(fileURLToPath(import.meta.url));
const code='6206f7424921145f03311160c878544d';
const template=readFileSync(join(source,'animation.html'),'utf8');
const css=readFileSync(join(source,'system.css'),'utf8');
const snapshots=JSON.parse(readFileSync(join(source,'system-snapshots.json'),'utf8'));
const html=template.replace('/* ORIGINAL_SYSTEM_CSS */',css).replace('/* SYSTEM_SNAPSHOTS */',JSON.stringify(snapshots).replaceAll('<','\\u003c'));
const temporary=mkdtempSync(join(tmpdir(),'fidelus-demo-build-'));
try{
 const file=join(temporary,'index.html');writeFileSync(file,html);
 const record=importDemo({source:file,title:'fidelus Consulting · KI-Assistent im bestehenden System',customer:'fidelus Consulting',code});
 console.log(`Demo aktualisiert: ${record.url}`);
}finally{rmSync(temporary,{recursive:true,force:true})}
