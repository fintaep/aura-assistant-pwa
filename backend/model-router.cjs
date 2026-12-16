const patterns={
  vision:/\b(image|photo|picture|screenshot|visual|vision|camera)\b/i,
  code:/\b(code|coding|program|programming|debug|bug|function|script|javascript|typescript|python|java|compile|terminal|regex|api)\b/i,
  reasoning:/\b(reason|reasoning|prove|proof|derive|equation|math|calculate|compare|analy[sz]e|tradeoff|step.by.step)\b/i
};
function task(messages) {
  const user=(Array.isArray(messages)?messages:[]).filter(item=>item?.role==='user').slice(-3);
  const text=user.map(item=>String(item.content||'')).join('\n');
  if(user.some(item=>Array.isArray(item.images)&&item.images.length))return 'vision';
  for(const kind of ['vision','code','reasoning'])if(patterns[kind].test(text))return kind;
  return 'general';
}
function choose(models,messages) {
  const available=(Array.isArray(models)?models:[]).map(item=>typeof item==='string'?item:item?.name)
    .filter(name=>typeof name==='string'&&/^[a-zA-Z0-9_.:/-]{1,100}$/.test(name)&&!/embed|(?:^|[/:_-])(bge|e5|all-minilm|cloud)(?:$|[/:_-])/i.test(name));
  if(!available.length)throw Error('No local Ollama models are installed.');
  const kind=task(messages),needles={vision:/vision|llava|moondream|bakllava|minicpm-v/i,code:/coder|code|devstral/i,
    reasoning:/reason|deepseek-r1|qwq|think|math/i,general:/llama|qwen|mistral|gemma|phi|command-r/i};
  const preferred=available.filter(name=>needles[kind].test(name));
  const selected=(preferred.length?preferred:available).slice().sort((a,b)=>a.localeCompare(b))[0];
  return {model:selected,task:kind,matched:preferred.length>0};
}
module.exports={task,choose};
