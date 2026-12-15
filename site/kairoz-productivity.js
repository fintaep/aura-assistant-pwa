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
  function add(storage,{type,text,amount,currency}) {
    text=String(text||'').trim();
    if(!['note','todo','expense'].includes(type) || !text || text.length>1000) throw Error('Enter valid text under 1,000 characters.');
    const items=load(storage);
    if(items.length>=500) throw Error('Remove an item before adding another.');
    const item={id:crypto.randomUUID(),type,text,created:new Date().toISOString(),done:false};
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
    item.done=!item.done;save(storage,items);
  }
  function remove(storage,id){save(storage,load(storage).filter(x=>x.id!==id));}
  return {load,add,toggle,remove};
});
