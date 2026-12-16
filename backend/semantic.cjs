function unit(vector){
  if(!Array.isArray(vector)||!vector.length||vector.length>16384||!vector.every(Number.isFinite))
    throw Error('Invalid embedding');
  const length=Math.sqrt(vector.reduce((sum,x)=>sum+x*x,0));
  if(!length||!Number.isFinite(length))throw Error('Invalid embedding length');
  return vector.map(x=>x/length);
}
async function rank({query,items,model},fetcher=fetch){
  if(typeof query!=='string'||!query.trim()||query.length>2000||
     typeof model!=='string'||!/^[a-zA-Z0-9_.-]+(:[a-zA-Z0-9_.-]+)?$/.test(model)||
     model.length>100||/cloud/i.test(model)||!Array.isArray(items)||!items.length||items.length>80||
     items.some(item=>typeof item!=='string'||!item.trim()||item.length>1200))throw Error('Invalid search');
  const response=await fetcher('http://127.0.0.1:11434/api/embed',{
    method:'POST',headers:{'Content-Type':'application/json'},redirect:'error',
    body:JSON.stringify({model,input:[query,...items],truncate:false}),signal:AbortSignal.timeout(60000)
  });
  if(!response.ok)throw Error('Embedding model unavailable');
  const {embeddings}=await response.json();
  if(!Array.isArray(embeddings)||embeddings.length!==items.length+1)throw Error('Invalid embedding count');
  const [target,...vectors]=embeddings.map(unit);
  return vectors.map((v,index)=>{
    if(v.length!==target.length)throw Error('Invalid embedding dimensions');
    const score=v.reduce((sum,x,i)=>sum+x*target[i],0);
    return {index,score:Math.min(1,Math.max(-1,score))};
  }).sort((a,b)=>b.score-a.score||a.index-b.index);
}
module.exports={rank};
