const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const missions=require('../backend/missions.cjs');
test('workspace search writes a report and resumes its checkpoint',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'kairoz-test-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  await fs.writeFile(path.join(root,'notes.md'),'First line\nKAIROZ mission\n');
  await fs.writeFile(path.join(root,'.env'),'KAIROZ secret');
  const env={KAIROZ_WORKSPACE:root};
  const run=await missions.execute({query:'KAIROZ'},env);
  assert.equal(run.status,'completed');
  assert.deepEqual(run.matches,[{file:'notes.md',line:2}]);
  assert.match(await fs.readFile(path.join(root,run.report),'utf8'),/notes.md:2/);
  assert.equal((await missions.list(env))[0].id,run.id);
  assert.deepEqual((await missions.execute({id:run.id},env)).completed,['scan','search','report']);
  await assert.rejects(missions.execute({id:'../../outside'},env));
});
test('workspace must be configured',async()=>{
  await assert.rejects(missions.execute({query:'test'},{}),/KAIROZ_WORKSPACE/);
});
test('interrupted search resumes from its saved file cursor',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'kairoz-resume-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const env={KAIROZ_WORKSPACE:root};
  await fs.writeFile(path.join(root,'a.md'),'needle');
  await fs.writeFile(path.join(root,'b.md'),'needle');
  const first=await missions.execute({query:'needle'},env);
  const file=path.join(root,'.kairoz',first.id+'.json');
  const saved=JSON.parse(await fs.readFile(file,'utf8'));
  saved.completed=['scan'];saved.status='running';saved.searchCursor=1;saved.matches=[{file:'a.md',line:1}];
  await fs.writeFile(file,JSON.stringify(saved));
  // A processed file must not be searched again after recovery.
  await fs.writeFile(path.join(root,'a.md'),'changed');
  const resumed=await missions.execute({id:first.id},env);
  assert.equal(resumed.status,'completed');
  assert.deepEqual(resumed.matches,[{file:'a.md',line:1},{file:'b.md',line:1}]);
});
test('scheduled searches require valid intervals and can be removed',async t=>{
  const scheduler=require('../backend/scheduler.cjs');
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'kairoz-schedule-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const env={KAIROZ_WORKSPACE:root};
  await assert.rejects(scheduler.add(env,'test',1));
  const item=await scheduler.add(env,'test',60);
  assert.equal((await scheduler.read(env))[0].id,item.id);
  await scheduler.remove(env,item.id);
  assert.deepEqual(await scheduler.read(env),[]);
});
