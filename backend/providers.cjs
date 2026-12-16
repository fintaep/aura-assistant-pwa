const definitions = {
  openai: {url:'https://api.openai.com/v1/chat/completions', prefix:'OPENAI'},
  gemini: {url:'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', prefix:'GEMINI'},
  claude: {url:'https://api.anthropic.com/v1/messages', prefix:'ANTHROPIC', anthropic:true},
  deepseek: {url:'https://api.deepseek.com/chat/completions', prefix:'DEEPSEEK'},
  grok: {url:'https://api.x.ai/v1/chat/completions', prefix:'XAI'}
};
function configured(env = process.env) {
  return Object.entries(definitions).filter(([,d])=>env[d.prefix+'_API_KEY'] && env[d.prefix+'_MODEL'])
    .map(([id,d])=>({id,model:env[d.prefix+'_MODEL']}));
}
async function complete(provider, messages, {env=process.env, fetcher=fetch,signal} = {}) {
  if (!Object.hasOwn(definitions, provider)) throw Error('Unknown provider');
  const d=definitions[provider], key=env[d.prefix+'_API_KEY'], model=env[d.prefix+'_MODEL'];
  if (!key || !model) throw Error('Provider is not configured');
  let headers={'Content-Type':'application/json'}, body={model,messages,stream:false};
  if (d.anthropic) {
    headers['x-api-key']=key;
    headers['anthropic-version']='2023-06-01';
    const system=messages.filter(m=>m.role==='system').map(m=>m.content).join('\n');
    body={model,system,max_tokens:1024,messages:messages.filter(m=>m.role!=='system')};
  } else headers.Authorization='Bearer '+key;
  try {
    const response=await fetcher(d.url,{method:'POST',headers,body:JSON.stringify(body),
      redirect:'error',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(90000)]):AbortSignal.timeout(90000)});
    if (!response.ok) throw Error('Provider returned HTTP '+response.status);
    const data=await response.json();
    const answer=d.anthropic ? data.content?.filter(c=>c.type==='text').map(c=>c.text).join('\n') :
      data.choices?.[0]?.message?.content;
    if (typeof answer!=='string' || !answer.trim()) throw Error('Empty provider response');
    return answer.trim();
  } catch (error) {
    // Do not expose response bodies or credentials to the browser.
    throw Error(/^Provider returned HTTP \d+$|^Empty provider response$/.test(error.message) ? error.message : 'Provider request failed');
  }
}
module.exports={configured,complete};
