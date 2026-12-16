import {chromium} from 'playwright';
import {createRequire} from 'node:module';
import {existsSync} from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
const {createServer}=require('../desktop/server.cjs');
const root=await fs.mkdtemp(path.join(os.tmpdir(),'kairoz-browser-'));
await fs.writeFile(path.join(root,'notes.md'),'KAIROZ test project');
const server=createServer({env:{KAIROZ_WORKSPACE:root},fetcher:async url=>({
  ok:true,json:async()=>url.endsWith('/api/tags')?{models:[{name:'llama3.2:3b'}]}:{message:{content:'A test image.'}}
})});
let browser;
try {
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(3210,'127.0.0.1',resolve)});
  const candidates=[process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'];
  browser=await chromium.launch({headless:true,executablePath:candidates.find(p=>p&&existsSync(p))});
  const page=await browser.newPage();
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:3210');
  await page.getByText('System monitor',{exact:true}).waitFor();
  await page.getByText('Add a skill',{exact:true}).click();
  await page.getByLabel('Describe a workflow',{exact:true}).fill('Make a study plan.');
  await page.getByRole('button',{name:'Draft skill with local AI'}).click();
  await page.getByText('Draft ready. Review and edit the instructions, then Save new skill.',{exact:true}).waitFor();
  assert.equal(await page.getByLabel('Workflow instructions',{exact:true}).inputValue(),'A test image.');
  assert.equal(await fs.stat(path.join(root,'.kairoz','skills')).catch(()=>null),null);
  await page.getByLabel('Skill name',{exact:true}).fill('study-helper');
  await page.getByLabel('Workflow instructions',{exact:true}).fill('Build a short study plan.');
  await page.getByRole('button',{name:'Save new skill'}).click();
  await page.getByText('Skill saved.',{exact:true}).waitFor();
  await page.getByLabel('Task for this skill',{exact:true}).fill('Plan tomorrow.');
  await page.getByRole('button',{name:'Run skill with local agents'}).click();
  await page.getByText('A test image.',{exact:true}).waitFor();
  await page.getByLabel('Saved skill',{exact:true}).selectOption('');
  await page.getByLabel('Search phrase').fill('KAIROZ');
  await page.getByRole('button',{name:'Run search and save report'}).click();
  await page.getByText('notes.md:1').waitFor();
  await page.getByRole('button',{name:'Schedule search'}).click();
  await page.getByText('KAIROZ · Daily').waitFor();
  const png=await page.evaluate(()=>{
    const canvas=document.createElement('canvas');canvas.width=16;canvas.height=16;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#50e6ef';ctx.fillRect(0,0,16,16);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await page.getByLabel('Image file').setInputFiles({name:'pixel.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await page.getByRole('button',{name:'Analyze locally'}).click();
  await page.getByText('A test image.').waitFor();
  await page.getByLabel('Entry type').selectOption('todo');
  await page.getByLabel('Text',{exact:true}).fill('Review project');
  await page.getByRole('button',{name:'Add entry'}).click();
  await page.getByRole('button',{name:'Generate daily briefing'}).click();
  await page.getByText('Open to-dos: 1',{exact:false}).waitFor();
  await page.getByRole('button',{name:'Open focus session'}).click();
  const focus=page.getByRole('dialog',{name:'Focus session'});
  await focus.getByLabel('Task',{exact:true}).fill('Review project');
  await focus.getByLabel('Minutes').fill('1');
  await focus.getByRole('button',{name:'Start'}).click();
  await focus.getByRole('button',{name:'Pause'}).click();
  await focus.getByRole('button',{name:'Resume'}).click();
  await focus.getByRole('button',{name:'Reset'}).click();
  await focus.getByRole('button',{name:'Close'}).click();
  await page.getByRole('button',{name:/What time is it/}).click();
  const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Save as Markdown'}).first().click()]);
  assert.match(download.suggestedFilename(),/\.md$/);
  assert.deepEqual(errors,[]);
  console.log('Desktop workspace and vision browser checks passed.');
} finally {
  await browser?.close();
  if(server.listening) await new Promise(r=>server.close(r));
  await fs.rm(root,{recursive:true,force:true});
}
