const readline=require('node:readline');
const rl=readline.createInterface({input:process.stdin});
rl.on('line',line=>{
  const msg=JSON.parse(line);
  if(msg.id===undefined)return;
  let result;
  if(msg.method==='initialize')result={protocolVersion:'2025-06-18',capabilities:{tools:{}},serverInfo:{name:'fixture',version:'1'}};
  else if(msg.method==='tools/list')result={tools:[{name:'echo',description:'Echo input',inputSchema:{type:'object'}},{name:'blocked',inputSchema:{type:'object'}}]};
  else if(msg.method==='tools/call')result={content:[{type:'text',text:JSON.stringify(msg.params.arguments)}]};
  else {process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:msg.id,error:{code:-32601,message:'Unknown'}})+'\n');return;}
  process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:msg.id,result})+'\n');
});
