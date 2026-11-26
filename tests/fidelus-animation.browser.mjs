import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const file=join(root,'demos/public/6206f7424921145f03311160c878544d/index.html');
const profile=mkdtempSync(join(tmpdir(),'fidelus-layer-check-'));
const browser=spawn(process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--no-first-run','--no-default-browser-check','--disable-background-networking','--remote-debugging-pipe',`--user-data-dir=${profile}`,'about:blank'],{stdio:['ignore','ignore','ignore','pipe','pipe']});
let sequence=0,buffer='',session;const pending=new Map(),errors=[];
browser.stdio[4].on('data',chunk=>{buffer+=chunk;let end;while((end=buffer.indexOf('\0'))>=0){const raw=buffer.slice(0,end);buffer=buffer.slice(end+1);if(!raw)continue;const message=JSON.parse(raw);if(message.method==='Runtime.exceptionThrown')errors.push(message.params.exceptionDetails);const operation=pending.get(message.id);if(!operation)continue;pending.delete(message.id);message.error?operation.reject(Error(JSON.stringify(message.error))):operation.resolve(message.result)}});
const send=(method,params={},target=session)=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});browser.stdio[3].write(JSON.stringify({id,method,params,...target?{sessionId:target}:{}})+'\0')});
async function evaluate(expression){const result=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(result.exceptionDetails)throw Error(JSON.stringify(result.exceptionDetails));return result.result.value}
async function seek(time){await evaluate(`document.querySelector('#timeline').value=${time};document.querySelector('#timeline').dispatchEvent(new Event('input',{bubbles:true}))`)}
async function screenshot(name){const result=await send('Page.captureScreenshot',{format:'png'});writeFileSync(join(tmpdir(),name),Buffer.from(result.data,'base64'))}
const timeout=setTimeout(()=>{browser.kill();for(const operation of pending.values())operation.reject(Error('Browser check timed out'));pending.clear()},45000);
try{
 const targets=await send('Target.getTargets',{},null);session=(await send('Target.attachToTarget',{targetId:targets.targetInfos.find(t=>t.type==='page').targetId,flatten:true},null)).sessionId;
 await send('Runtime.enable');await send('Page.enable');await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await send('Page.navigate',{url:pathToFileURL(file).href});
 for(let n=0;n<100;n++){if(await evaluate("!!document.querySelector('#system-screen .detail-page, #system-screen .page')"))break;await new Promise(r=>setTimeout(r,30))}
 let overlapChecks=0;
 for(const [width,height] of [[1440,1000],[1280,800],[1024,768],[390,844]]){
  await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600});
  for(const time of [31,41,45,49,53,63,75,80,86,92]){
   await seek(time);
   const result=await evaluate(`(()=>{
    const screen=document.querySelector('#system-screen'),panel=document.querySelector('#assistant'),tabs=screen.querySelector('.detail-tabs');
    if(!tabs)return {overlap:false};
    const p=panel.getBoundingClientRect(),t=tabs.getBoundingClientRect();
    const left=Math.max(p.left,t.left),right=Math.min(p.right,t.right),top=Math.max(p.top,t.top),bottom=Math.min(p.bottom,t.bottom);
    if(right<=left||bottom<=top)return {overlap:false};
    const inert=screen.inert;screen.inert=false;
    try{const foreground=document.elementFromPoint((left+right)/2,(top+bottom)/2);return {overlap:true,assistantOnTop:panel.contains(foreground),foreground:foreground?.className};}
    finally{screen.inert=inert;}
   })()`);
   if(result.overlap){overlapChecks++;if(!result.assistantOnTop){await screenshot('fidelus-layer-regression-before.png');throw Error(`Project tabs cover the assistant at ${width}×${height}, ${time}s (${result.foreground})`)}}
  }
  await seek(41);await screenshot(width===390?'fidelus-layer-fixed-mobile.png':`fidelus-layer-fixed-${width}.png`);
 }
 if(!overlapChecks)throw Error('No overlap geometry exercised');
 if(errors.length)throw Error(JSON.stringify(errors));
 console.log(`PASS: assistant remains above project tabs in ${overlapChecks} overlapping scenes across desktop and mobile; no runtime errors.`);
}finally{clearTimeout(timeout);if(browser.exitCode===null){browser.kill();await new Promise(r=>browser.once('exit',r))}rmSync(profile,{recursive:true,force:true})}
