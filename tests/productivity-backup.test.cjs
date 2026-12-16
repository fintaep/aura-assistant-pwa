const test=require('node:test');
const assert=require('node:assert/strict');
const productivity=require('../site/kairoz-productivity.js');
const backup=require('../site/kairoz-backup.js');
const {createMonitor}=require('../backend/system-status.cjs');
function storage(){
  const map=new Map();
  return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
}
test('personal entries validate amounts and persist completion',()=>{
  const s=storage();
  const todo=productivity.add(s,{type:'todo',text:'Review'});
  productivity.toggle(s,todo.id);
  assert.equal(productivity.load(s)[0].done,true);
  productivity.add(s,{type:'expense',text:'Lunch',amount:'12.50',currency:'INR'});
  assert.equal(productivity.load(s)[0].cents,1250);
  assert.throws(()=>productivity.add(s,{type:'expense',text:'Bad',amount:'-2',currency:'INR'}));
});
test('daily briefing summarizes local tasks and expenses by currency',()=>{
  const s=storage();
  productivity.add(s,{type:'todo',text:'Open task'});
  const done=productivity.add(s,{type:'todo',text:'Finished task'});
  productivity.toggle(s,done.id);
  productivity.add(s,{type:'note',text:'Meeting notes'});
  productivity.add(s,{type:'expense',text:'Lunch',amount:'12.50',currency:'INR'});
  productivity.add(s,{type:'expense',text:'Coffee',amount:'3.00',currency:'USD'});
  const summary=productivity.dailySummary(s);
  assert.equal(summary.openTodos,1);assert.equal(summary.completedToday,1);assert.equal(summary.notes,1);
  assert.deepEqual(summary.openTasks,['Open task']);assert.deepEqual(summary.expenses,{USD:300,INR:1250});
});
test('local suggestions use due dates and repeated completion hours',()=>{
  const s=storage(),now=new Date(2026,11,16,12).getTime();
  productivity.add(s,{type:'todo',text:'Due task',due:new Date(now+3600000).toISOString()});
  assert.throws(()=>productivity.add(s,{type:'todo',text:'Invalid',due:'bad date'}));
  const items=productivity.load(s);
  for(let day=1;day<=3;day++)items.push({id:String(day),type:'todo',text:'Done',done:true,
    completedAt:new Date(2026,11,16-day,9,15).toISOString()});
  s.setItem('kairoz-productivity-v1',JSON.stringify(items));
  const suggestions=productivity.suggestions(s,now);
  assert.equal(suggestions[0].text,'Due task');
  assert.deepEqual(suggestions[1],{kind:'habit',hour:9,days:3});
});
test('focus sessions pause, resume and complete using the saved deadline',()=>{
  const s=storage();
  productivity.focusStart(s,{task:'Review',minutes:1},1000);
  assert.equal(productivity.focusLoad(s,11000).remaining,50);
  assert.equal(productivity.focusPause(s,11000).status,'paused');
  assert.equal(productivity.focusResume(s,21000).endsAt,71000);
  assert.equal(productivity.focusLoad(s,71000).status,'done');
  assert.equal(productivity.focusReset(s).status,'idle');
  assert.throws(()=>productivity.focusStart(s,{minutes:100}),/1 to 90 minutes/);
});
test('encrypted backup authenticates and restores only allowed data',async()=>{
  const s=storage(),target=storage();
  productivity.add(s,{type:'note',text:'Private note'});
  s.setItem('secret-token','do not export');
  const file=await backup.exportData(s,'a long test passphrase');
  assert.ok(!file.includes('Private note'));
  await assert.rejects(backup.decrypt(file,'incorrect passphrase'));
  const data=await backup.decrypt(file,'a long test passphrase');
  backup.restore(target,data);
  assert.equal(productivity.load(target)[0].text,'Private note');
  assert.equal(target.getItem('secret-token'),null);
});
test('system monitor returns real memory counters',async()=>{
  const data=await createMonitor({})();
  assert.ok(data.memory.total>0 && data.memory.free>=0);
});
