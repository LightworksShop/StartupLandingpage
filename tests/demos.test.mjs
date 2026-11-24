import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,existsSync,rmSync,symlinkSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {importDemo,unindexedHtml} from '../scripts/demos.mjs';

const require=createRequire(import.meta.url);
const express=require('express');
const {createDemoRouter}=require('../lib/demo-router.cjs');
const html='<html><head><title>Demo</title></head><body>Animation<script>window.demo=true;</script></body></html>';
function fixture(t){const dir=mkdtempSync(join(tmpdir(),'website-demos-test-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const source=join(dir,'source');mkdirSync(source);writeFileSync(join(source,'index.html'),html);return{dir,source}}

test('adding noindex is idempotent',()=>{assert.equal(unindexedHtml(unindexedHtml(html)),unindexedHtml(html));});

test('new demo receives a random link, noindex HTML and a separate registry',t=>{
 const {dir,source}=fixture(t);
 const record=importDemo({source,title:'KI-Demo',customer:'Testkunde'},dir);
 assert.match(record.code,/^[a-f0-9]{32}$/);
 assert.equal(record.url,`https://smartwerk-software.de/demos/${record.code}/`);
 const content=readFileSync(join(dir,'demos/public',record.code,'index.html'),'utf8');
 assert.match(content,/<meta name="robots" content="noindex, nofollow">/);
 assert.match(content,/window.demo=true/);
 assert.equal(JSON.parse(readFileSync(join(dir,'demos/registry.json')))[0].customer,'Testkunde');
 assert.equal(existsSync(join(dir,'demos/public/registry.json')),false);
 const second=importDemo({source,title:'Andere Demo'},dir);
 assert.notEqual(second.code,record.code);
});

test('an update preserves the code and removes stale assets',t=>{
 const {dir,source}=fixture(t);
 writeFileSync(join(source,'old.js'),'console.log("old")');
 const initial=importDemo({source,title:'Erste Version'},dir);
 rmSync(join(source,'old.js'));
 writeFileSync(join(source,'index.html'),html.replace('Animation','Aktualisiert'));
 const updated=importDemo({source,title:'Neue Version',code:initial.code},dir);
 assert.equal(updated.url,initial.url);
 assert.equal(updated.createdAt,initial.createdAt);
 assert.equal(existsSync(join(dir,'demos/public',initial.code,'old.js')),false);
 assert.match(readFileSync(join(dir,'demos/public',initial.code,'index.html'),'utf8'),/Aktualisiert/);
 assert.equal(JSON.parse(readFileSync(join(dir,'demos/registry.json'))).length,1);
});

test('invalid imports and unknown update codes leave the published state intact',t=>{
 const {dir,source}=fixture(t);
 const initial=importDemo({source,title:'Vorher'},dir);
 const previous=readFileSync(join(dir,'demos/public',initial.code,'index.html'),'utf8');
 writeFileSync(join(source,'.env'),'NOT_A_REAL_SECRET');
 assert.throws(()=>importDemo({source,title:'Ungueltig',code:initial.code},dir),/Dateiname/);
 assert.equal(readFileSync(join(dir,'demos/public',initial.code,'index.html'),'utf8'),previous);
 assert.equal(JSON.parse(readFileSync(join(dir,'demos/registry.json')))[0].title,'Vorher');
 assert.equal(readdirSync(join(dir,'demos')).some(name=>name.startsWith('.incoming-')||name==='.import.lock'),false);
 assert.throws(()=>importDemo({source,title:'Unbekannt',code:'a'.repeat(32)},dir),/Unbekannter Code/);
 assert.throws(()=>importDemo({source,title:'Pfad',code:'../../bad'},dir),/32/);
});

test('symlinks, package manifests and source maps are rejected',t=>{
 for(const name of ['package.json','bundle.js.map','source.ts']){
  const {dir,source}=fixture(t);writeFileSync(join(source,name),'{}');
  assert.throws(()=>importDemo({source,title:'Ungueltig'},dir),/Keine Demo-Datei/);
 }
 const {dir,source}=fixture(t);writeFileSync(join(dir,'outside.js'),'not public');symlinkSync(join(dir,'outside.js'),join(source,'linked.js'));
 assert.throws(()=>importDemo({source,title:'Symlink'},dir),/Symlink/);
});

test('relative assets and nested HTML work and every HTML file gets noindex',t=>{
 const {dir,source}=fixture(t);mkdirSync(join(source,'assets'));mkdirSync(join(source,'pages'));
 writeFileSync(join(source,'assets/app.js'),'window.ready=true');
 writeFileSync(join(source,'pages/more.html'),html.replace('<title>','<meta name="robots" content="index,follow"><title>'));
 const record=importDemo({source,title:'Mit Assets'},dir);
 assert.deepEqual(record.files,['assets/app.js','index.html','pages/more.html']);
 const nested=readFileSync(join(dir,'demos/public',record.code,'pages/more.html'),'utf8');
 assert.match(nested,/noindex, nofollow/);assert.doesNotMatch(nested,/content="index,follow"/);
});

test('public HTTP routes serve demos and assets but never the registry or other website files',async t=>{
 const {dir,source}=fixture(t);writeFileSync(join(source,'app.js'),'window.asset=true');
 const record=importDemo({source,title:'HTTP-Demo'},dir);
 const app=express();app.use('/demos',createDemoRouter(join(dir,'demos/public')));app.get('/',(_req,res)=>res.send('Existing website'));
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
 const origin=`http://127.0.0.1:${server.address().port}`;
 const response=await fetch(`${origin}/demos/${record.code}/`);
 assert.equal(response.status,200);assert.match(await response.text(),/Animation/);
 assert.match(response.headers.get('x-robots-tag'),/noindex/);assert.equal(response.headers.get('referrer-policy'),'no-referrer');assert.equal(response.headers.get('cache-control'),'no-cache');
 const redirect=await fetch(`${origin}/demos/${record.code}`,{redirect:'manual'});assert.equal(redirect.status,301);assert.equal(redirect.headers.get('location'),`/demos/${record.code}/`);
 const head=await fetch(`${origin}/demos/${record.code}/`,{method:'HEAD'});assert.equal(head.status,200);assert.equal(await head.text(),'');
 assert.equal(await (await fetch(`${origin}/demos/${record.code}/app.js`)).text(),'window.asset=true');
 for(const path of ['/demos','/demos/','/demos/registry.json','/demos/public/registry.json','/demos/'+record.code+'/.env','/demos/'+record.code+'/missing.js','/demos/not-a-code/'])assert.equal((await fetch(origin+path)).status,404,path);
 assert.equal((await fetch(`${origin}/demos/${record.code}/`,{method:'POST'})).status,404);
 assert.equal(await(await fetch(origin+'/')).text(),'Existing website');
});
