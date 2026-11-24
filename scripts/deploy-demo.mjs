import {readFileSync,mkdtempSync,cpSync,writeFileSync,rmSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {root} from './demos.mjs';

const code=process.argv[2];
if (!/^[a-f0-9]{32}$/.test(code || '')) { console.error('Aufruf: npm run demo:deploy -- DEMO_CODE');process.exit(1); }
const registry=JSON.parse(readFileSync(join(root,'demos/registry.json'),'utf8'));
const record=registry.find(item=>item.code===code);
if(!record)throw Error('Demo ist nicht in der internen Übersicht registriert.');
const host=process.env.SMARTWERK_DEMO_SSH_HOST || 'smartwerk';
const ssh=['-o','BatchMode=yes','-o','ConnectTimeout=12',host];
const remote=`/var/www/landingpage/demos/.incoming-${code}-${randomBytes(6).toString('hex')}`;
const local=mkdtempSync(join(tmpdir(),'smartwerk-demo-'));
function run(command,args,input){return new Promise((resolve,reject)=>{const child=spawn(command,args,{stdio:['pipe','pipe','pipe']});let out='',error='';child.stdout.on('data',c=>out+=c);child.stderr.on('data',c=>error+=c);child.once('error',reject);child.once('exit',status=>status===0?resolve(out):reject(Error(error||`${command} exited ${status}`)));child.stdin.end(input)})}
try {
 cpSync(join(root,'demos/public',code),join(local,'demo'),{recursive:true});
 writeFileSync(join(local,'record.json'),JSON.stringify(record));
 await run('ssh',[...ssh,`umask 022; mkdir -p '${remote}'`]);
 const archive=spawn('tar',['-C',local,'-cf','-','demo','record.json'],{stdio:['ignore','pipe','pipe']});
 const upload=spawn('ssh',[...ssh,`tar -xf - -C '${remote}'`],{stdio:['pipe','pipe','pipe']});
 archive.stdout.pipe(upload.stdin);
 await Promise.all([archive,upload].map(child=>new Promise((resolve,reject)=>{let error='';child.stderr.on('data',c=>error+=c);child.once('error',reject);child.once('exit',status=>status===0?resolve():reject(Error(error||`Upload exited ${status}`)))})));
 const finalize=`import json,os,shutil,pathlib,fcntl\nbase=pathlib.Path('/var/www/landingpage/demos')\nincoming=pathlib.Path(${JSON.stringify(remote)})\nrecord=json.loads((incoming/'record.json').read_text())\ncode=record['code']\n(base/'public').mkdir(parents=True,exist_ok=True)\nwith (base/'.deploy.lock').open('w') as lock:\n fcntl.flock(lock,fcntl.LOCK_EX)\n registry_file=base/'registry.json'\n registry=json.loads(registry_file.read_text()) if registry_file.exists() else []\n destination=base/'public'/code\n backup=base/('.previous-'+code)\n if backup.exists(): raise RuntimeError('Previous deployment backup exists; inspect before retrying.')\n existed=destination.exists()\n if existed: destination.rename(backup)\n try:\n  (incoming/'demo').rename(destination)\n  registry=[r for r in registry if r['code']!=code]+[record]\n  temporary=base/('.registry-'+code+'.tmp')\n  temporary.write_text(json.dumps(registry,indent=2)+'\\n')\n  temporary.replace(registry_file)\n except Exception:\n  if destination.exists(): shutil.rmtree(destination)\n  if existed: backup.rename(destination)\n  raise\n if existed: shutil.rmtree(backup)\nshutil.rmtree(incoming)\nprint(json.dumps({'uploaded':True,'url':record['url']}))\n`;
 console.log(await run('ssh',[...ssh,'python3 -'],finalize));
 const response=await fetch(record.url,{redirect:'follow'});
 if(response.status!==200 || !(response.headers.get('x-robots-tag')||'').includes('noindex')) {
  console.error(`Dateien übertragen. Die öffentliche Nginx-Route ist noch nicht bereit (HTTP ${response.status}). Einmalige Aktivierung: Docs/Demos.md.`);
  process.exitCode=1;
 }else console.log(`Veröffentlicht: ${record.url}`);
}finally{rmSync(local,{recursive:true,force:true})}
