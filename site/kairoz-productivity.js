(function(root,factory){
  const api=factory();
  if(typeof module==='object' && module.exports) module.exports=api;
  else root.KairozProductivity=api;
})(globalThis,function(){
  const key='kairoz-productivity-v1';
  function load(storage) {
    try {
      const data=JSON.parse(storage.getItem(key)||'[]');
      return Array.isArray(data)?data.filter(x=>x && typeof x.id==='string' && typeof x.text==='string' &&
        ['note','todo','expense'].includes(x.type)).slice(0,500):[];
    } catch { return []; }
  }
  function save(storage,items){storage.setItem(key,JSON.stringify(items));}
  function add(storage,{type,text,amount,currency,due}) {
    text=String(text||'').trim();
    if(!['note','todo','expense'].includes(type) || !text || text.length>1000) throw Error('Enter valid text under 1,000 characters.');
    const items=load(storage);
    if(items.length>=500) throw Error('Remove an item before adding another.');
    const item={id:crypto.randomUUID(),type,text,created:new Date().toISOString(),done:false};
    if(type==='todo' && due) {
      const time=new Date(due);
      if(typeof due!=='string'||!Number.isFinite(time.getTime()))throw Error('Enter a valid due date.');
      item.due=time.toISOString();
    }
    if(type==='expense') {
      if(!/^\d{1,8}(\.\d{1,2})?$/.test(String(amount)) || Number(amount)<=0 || !['INR','USD','EUR','GBP'].includes(currency))
        throw Error('Enter a positive amount with up to two decimal places and select a currency.');
      item.cents=Math.round(Number(amount)*100);item.currency=currency;
    }
    save(storage,[item,...items]);
    return item;
  }
  function toggle(storage,id) {
    const items=load(storage),item=items.find(x=>x.id===id && x.type==='todo');
    if(!item) throw Error('To-do not found.');
    item.done=!item.done;if(item.done)item.completedAt=new Date().toISOString();else delete item.completedAt;save(storage,items);
  }
  function remove(storage,id){save(storage,load(storage).filter(x=>x.id!==id));}
  function suggestions(storage,now=Date.now()) {
    const items=load(storage),result=[];
    for(const item of items.filter(x=>x.type==='todo'&&!x.done&&typeof x.due==='string')
      .filter(x=>Number.isFinite(Date.parse(x.due))&&Date.parse(x.due)<=now+86400000)
      .sort((a,b)=>Date.parse(a.due)-Date.parse(b.due)).slice(0,5)) {
      result.push({kind:'due',text:item.text,due:item.due,overdue:Date.parse(item.due)<now});
    }
    // Suggest a time window only after activity on at least three distinct days.
    const hours=new Map();
    for(const item of items) {
      if(item.type!=='todo'||!item.done||!item.completedAt)continue;
      const date=new Date(item.completedAt);
      if(!Number.isFinite(date.getTime())||date.getTime()>now||now-date.getTime()>30*86400000)continue;
      const hour=date.getHours(),day=date.getFullYear()+'-'+date.getMonth()+'-'+date.getDate();
      if(!hours.has(hour))hours.set(hour,new Set());
      hours.get(hour).add(day);
    }
    const best=[...hours].sort((a,b)=>b[1].size-a[1].size||a[0]-b[0])[0];
    if(best&&best[1].size>=3)result.push({kind:'habit',hour:best[0],days:best[1].size});
    return result;
  }
  function dailySummary(storage,now=new Date()) {
    function day(value){const d=new Date(value);if(Number.isNaN(d.getTime()))return '';return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
    const date=day(now),items=load(storage);
    const totals={};
    for(const item of items)if(item.type==='expense'&&day(item.created)===date&&['INR','USD','EUR','GBP'].includes(item.currency)&&Number.isSafeInteger(item.cents))
      totals[item.currency]=(totals[item.currency]||0)+item.cents;
    return {date,openTodos:items.filter(item=>item.type==='todo'&&!item.done).length,
      completedToday:items.filter(item=>item.type==='todo'&&item.done&&day(item.completedAt)===date).length,
      openTasks:items.filter(item=>item.type==='todo'&&!item.done).slice(0,10).map(item=>item.text),
      notes:items.filter(item=>item.type==='note').length,expenses:totals};
  }
  const focusKey='kairoz-focus-v1';
  function focusLoad(storage,now=Date.now()) {
    const idle={status:'idle',task:'',duration:1500,remaining:1500,endsAt:null};
    try {
      const state=JSON.parse(storage.getItem(focusKey)||'null');
      if(!state||!['running','paused','done'].includes(state.status)||!Number.isInteger(state.duration)||state.duration<60||state.duration>5400||
        !Number.isInteger(state.remaining)||state.remaining<0||state.remaining>state.duration||typeof state.task!=='string')return idle;
      if(state.status==='running') {
        if(!Number.isFinite(state.endsAt))return idle;
        state.remaining=Math.max(0,Math.ceil((state.endsAt-now)/1000));
        if(!state.remaining){state.status='done';state.endsAt=null;storage.setItem(focusKey,JSON.stringify(state));}
      }
      return state;
    } catch{return idle;}
  }
  function focusStart(storage,{task='',minutes=25}={},now=Date.now()) {
    if(!Number.isInteger(Number(minutes))||Number(minutes)<1||Number(minutes)>90||String(task).length>100)throw Error('Choose 1 to 90 minutes and a task under 100 characters.');
    const duration=Number(minutes)*60,state={status:'running',task:String(task).trim(),duration,remaining:duration,endsAt:now+duration*1000};
    storage.setItem(focusKey,JSON.stringify(state));return state;
  }
  function focusPause(storage,now=Date.now()) {
    const state=focusLoad(storage,now);if(state.status==='running'){state.status='paused';state.endsAt=null;storage.setItem(focusKey,JSON.stringify(state));}return state;
  }
  function focusResume(storage,now=Date.now()) {
    const state=focusLoad(storage,now);if(state.status==='paused'){state.status='running';state.endsAt=now+state.remaining*1000;storage.setItem(focusKey,JSON.stringify(state));}return state;
  }
  function focusReset(storage){storage.removeItem(focusKey);return focusLoad(storage);}
  return {load,add,toggle,remove,suggestions,dailySummary,focusLoad,focusStart,focusPause,focusResume,focusReset};
});
