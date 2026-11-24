import {randomBytes,createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,readdirSync,lstatSync,existsSync,renameSync,rmSync,openSync,closeSync} from 'node:fs';
import {resolve,dirname,join,extname} from 'node:path';
import {fileURLToPath} from 'node:url';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const extensions = new Set(['.html','.css','.js','.mjs','.json','.png','.jpg','.jpeg','.svg','.webp','.avif','.gif','.ico','.woff','.woff2','.ttf','.otf','.mp4','.webm','.mp3','.wav','.ogg','.pdf']);
const blockedNames = new Set(['package.json','package-lock.json','registry.json','hosting.json']);
const codePattern = /^[a-f0-9]{32}$/;

export function unindexedHtml(html) {
  if (!/<head\b[^>]*>/i.test(html)) throw Error('HTML-Dateien benötigen ein <head>-Element.');
  const clean = html.replace(/<meta\b(?=[^>]*\bname\s*=\s*["'](?:robots|googlebot)["'])[^>]*>/gi, '');
  return clean.replace(/<head\b[^>]*>[\t \r\n]*/i, match => `${match.trimEnd()}\n<meta name="robots" content="noindex, nofollow">\n`);
}

function readRegistry(base) {
  const file = join(base, 'demos/registry.json');
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [];
}

export function importDemo({source,title,customer='',code}, base=root) {
  if (!source || !title?.trim()) throw Error('--source und --title sind erforderlich.');
  if (code && !codePattern.test(code)) throw Error('--code muss aus 32 kleinen Hexadezimalzeichen bestehen.');
  const origin = resolve(source);
  const sourceStat = lstatSync(origin);
  if (sourceStat.isSymbolicLink()) throw Error('Symlinks werden nicht veröffentlicht.');
  if (!sourceStat.isDirectory() && extname(origin).toLowerCase() !== '.html') throw Error('Quelle muss eine HTML-Datei oder ein Demo-Verzeichnis sein.');
  const directory = join(base, 'demos');
  mkdirSync(directory, {recursive:true});
  const lock = join(directory, '.import.lock');
  const lockHandle = openSync(lock, 'wx');
  let staging, backup, destination, previousExists=false, activated=false;
  try {
    const registry = readRegistry(base);
    let record;
    if (code) {
      record = registry.find(item => item.code === code);
      if (!record) throw Error('Unbekannter Code. Für neue Demos --code weglassen.');
    } else {
      do { code = randomBytes(16).toString('hex'); } while (registry.some(item => item.code === code) || existsSync(join(directory, 'public', code)));
    }
    mkdirSync(join(directory, 'public'), {recursive:true});
    destination = join(directory, 'public', code);
    staging = join(directory, `.incoming-${code}-${randomBytes(6).toString('hex')}`);
    backup = join(directory, `.previous-${code}-${randomBytes(6).toString('hex')}`);
    mkdirSync(staging);
    const files=[];
    function copy(file, relative) {
      const info = lstatSync(file);
      if (info.isSymbolicLink()) throw Error(`Symlink nicht erlaubt: ${relative}`);
      if (!relative.split('/').every(part=>/^[A-Za-z0-9_][A-Za-z0-9._-]*$/.test(part))) throw Error(`Ungültiger öffentlicher Dateiname: ${relative}`);
      if (info.isDirectory()) {
        mkdirSync(join(staging, relative), {recursive:true});
        for (const entry of readdirSync(file)) copy(join(file, entry), `${relative}/${entry}`);
        return;
      }
      if (!info.isFile() || !extensions.has(extname(relative).toLowerCase()) || blockedNames.has(relative.split('/').at(-1).toLowerCase())) throw Error(`Keine Demo-Datei: ${relative}`);
      let contents=readFileSync(file);
      if (extname(relative).toLowerCase()==='.html') contents=Buffer.from(unindexedHtml(contents.toString('utf8')));
      mkdirSync(dirname(join(staging,relative)),{recursive:true});
      writeFileSync(join(staging,relative),contents);
      files.push(relative);
    }
    if (sourceStat.isDirectory()) for (const entry of readdirSync(origin)) copy(join(origin,entry),entry);
    else copy(origin,'index.html');
    if (!existsSync(join(staging,'index.html'))) throw Error('index.html fehlt im Demo-Verzeichnis.');
    const now=new Date().toISOString();
    const updated={code,title:title.trim(),customer:customer || record?.customer || '',createdAt:record?.createdAt || now,updatedAt:now,url:`https://smartwerk-software.de/demos/${code}/`,files:files.sort(),sha256:createHash('sha256').update(readFileSync(join(staging,'index.html'))).digest('hex')};
    const next=record?registry.map(item=>item.code===code?updated:item):[...registry,updated];
    previousExists=existsSync(destination);
    if (previousExists) renameSync(destination,backup);
    renameSync(staging,destination);activated=true;
    const registryTemp=join(directory,`.registry-${randomBytes(6).toString('hex')}.tmp`);
    try { writeFileSync(registryTemp,JSON.stringify(next,null,2)+'\n');renameSync(registryTemp,join(directory,'registry.json')); }
    finally { if(existsSync(registryTemp))rmSync(registryTemp); }
    if (previousExists)rmSync(backup,{recursive:true});
    return updated;
  } catch(error) {
    if (activated && existsSync(destination))rmSync(destination,{recursive:true});
    if (backup && existsSync(backup))renameSync(backup,destination);
    throw error;
  } finally {
    if (staging && existsSync(staging))rmSync(staging,{recursive:true});
    closeSync(lockHandle);rmSync(lock,{force:true});
  }
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try {
    const [command,...args]=process.argv.slice(2);
    if (command==='list') {
      for (const item of readRegistry(root)) console.log(`${item.title}\t${item.customer}\t${item.url}`);
    } else if (command==='import') {
      const options={};
      for(let i=0;i<args.length;i+=2){const name=args[i].replace(/^--/,'');if(!['source','title','customer','code'].includes(name)||!args[i].startsWith('--')||!args[i+1]||options[name]!==undefined)throw Error('Erlaubt: --source, --title, --customer und --code mit je einem Wert.');options[name]=args[i+1];}
      const result=importDemo(options);
      console.log(JSON.stringify(result,null,2));
      console.log('\nVorbereitet. Öffentlich erreichbar nach dem Website-Deployment.');
    } else throw Error('Aufruf: node scripts/demos.mjs import --source DATEI_ODER_ORDNER --title TITEL [--customer KUNDE] [--code BESTEHENDER_CODE] | list');
  } catch(error) { console.error(error.message);process.exitCode=1; }
}
