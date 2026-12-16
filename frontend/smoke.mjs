import {chromium} from 'playwright';
import {existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const {createServer} = require('../desktop/server.cjs');
const server = createServer();
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const candidates = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
];
let browser;
try {
  browser = await chromium.launch({headless:true, executablePath:candidates.find(p=>p && existsSync(p))});
  for (const viewport of [{width:1280,height:900},{width:390,height:844}]) {
    const page = await browser.newPage({viewport});
    const errors = [];
    page.on('pageerror', error=>errors.push(error.message));
    await page.goto('http://127.0.0.1:' + server.address().port);
    await page.getByLabel('Mission name').fill('Release');
    await page.getByLabel('Steps, one per line').fill('Build\nTest');
    await page.getByRole('button',{name:'Create mission'}).click();
    await page.getByLabel('Build',{exact:true}).check();
    assert.equal(await page.getByText('Release · 1/2').count(),1);
    await page.getByLabel('Add text document').setInputFiles({
      name:'notes.txt',mimeType:'text/plain',buffer:Buffer.from('Project uses cyan.')
    });
    await page.getByText('notes.txt').waitFor();
    await page.getByLabel('Message KAIROZ').fill('What time is it?');
    await page.getByRole('button',{name:'Send message'}).click();
    await page.locator('.bubble.assistant').waitFor();
    await page.getByLabel('Message KAIROZ').fill('Who are you?');
    await page.getByRole('button',{name:'Send message'}).click();
    await page.locator('.bubble.assistant').filter({hasText:'your personal assistant'}).waitFor();
    assert.ok(!(await page.locator('.bubble.assistant').allTextContents()).some(text=>/\bAura\b/.test(text)));
    await page.locator('#settingsBtn').click();
    await page.locator('#localModel').fill('llama3.2');
    await page.locator('#memoryConsent').check();
    await page.locator('#memoryVersionsConsent').check();
    await page.locator('#saveAI').click();
    await page.locator('#saveVoice').click();
    for(const fact of ['Project Alpha','Project Beta']){
      await page.getByLabel('Message KAIROZ').fill('remember '+fact);
      await page.getByRole('button',{name:'Send message'}).click();
    }
    await page.locator('#settingsBtn').click();
    assert.ok(await page.locator('#memoryVersionsList details').count()>=2);
    await page.locator('#saveVoice').click();
    await page.locator('#addTop').click();
    await page.locator('#reminderTitle').fill('Review release');
    await page.locator('#reminderTime').fill('2099-01-01T12:00');
    await page.locator('#reminderForm button.primary').click();
    await page.getByText('Review release').first().waitFor();
    await page.reload();
    await page.getByText('Release · 1/2').waitFor();
    assert.deepEqual(errors,[]);
    await page.close();
  }
  const offlineContext=await browser.newContext();
  const offlinePage=await offlineContext.newPage();
  await offlinePage.goto('http://127.0.0.1:'+server.address().port);
  await offlinePage.evaluate(async()=>{
    await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
    if(!navigator.serviceWorker.controller)await new Promise(resolve=>navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true}));
  });
  await offlineContext.setOffline(true);
  await offlinePage.reload();
  await offlinePage.getByLabel('Message KAIROZ').waitFor();
  await offlinePage.getByLabel('Message KAIROZ').fill('What time is it?');
  await offlinePage.getByRole('button',{name:'Send message'}).click();
  await offlinePage.locator('.bubble.assistant').waitFor();
  await offlineContext.close();
  console.log('Desktop and mobile browser smoke tests passed.');
} finally {
  await browser?.close();
  await new Promise(resolve=>server.close(resolve));
}
