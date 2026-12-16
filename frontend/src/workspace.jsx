import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';

function ChatComposer() {
  const [generating,setGenerating]=useState(false);
  useEffect(()=>{
    const update=event=>setGenerating(event.detail);
    window.addEventListener('kairoz:generating',update);
    return ()=>window.removeEventListener('kairoz:generating',update);
  },[]);
  const [text, setText] = useState('');
  const [agents,setAgents]=useState(false);
  const desktop=location.protocol==='http:'&&['127.0.0.1','localhost'].includes(location.hostname)&&location.port==='3210';
  return <form className="chatbar" onSubmit={event=>{
    event.preventDefault();
    if (!text.trim()) return;
    window.dispatchEvent(new CustomEvent('kairoz:submit',{detail:desktop&&agents?{mode:'agents',question:text}:text}));
    setText('');
  }}>
    {desktop&&<label style={{display:'flex',alignItems:'center',gap:5,fontSize:12,color:'var(--muted)',whiteSpace:'nowrap'}}><input type="checkbox" style={{flex:'none',width:14}} checked={agents} onChange={event=>setAgents(event.target.checked)}/>Multi-agent</label>}
    {generating&&<button type="button" className="small-link" aria-label="Stop reply" onClick={()=>window.dispatchEvent(new Event('kairoz:interrupt'))}>Stop</button>}
    <input id="chatInput" value={text} onChange={event=>setText(event.target.value)}
      placeholder="Type a message to KAIROZ…" aria-label="Message KAIROZ" autoComplete="off" />
    <button className="send" aria-label="Send message"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m5 12 14-7-5 14-3-6-6-1Z" strokeLinejoin="round"/><path d="m11 13 4-4" strokeLinecap="round"/></svg></button>
  </form>;
}

function CorrectionForm() {
  const [open,setOpen]=useState(false),[text,setText]=useState(''),[message,setMessage]=useState('');
  function save(event) {
    event.preventDefault();
    try {
      window.KairozCore.saveCorrection(localStorage,text);
      setText('');setOpen(false);setMessage('Correction saved to local memory.');
    } catch(e){setMessage(e.message);}
  }
  return <div>
    <button className="small-link" onClick={()=>{setOpen(!open);setMessage('');}}>{open?'Cancel correction':'Save a correction'}</button>
    {open&&<form onSubmit={save}>
      <label>What should KAIROZ remember?<textarea required maxLength={470} value={text} onChange={e=>setText(e.target.value)} style={{width:'100%'}}/></label>
      <p className="voice-note">Requires local memory in Settings. This instruction can be removed from saved memories.</p>
      <button className="btn">Save correction</button>
    </form>}
    {message&&<p role="status">{message}</p>}
  </div>;
}

function ChatBubbles() {
  const [items, setItems] = useState(()=>window.KairozCore.settings(localStorage).history?
    window.KairozCore.history(localStorage).map(m=>({id:crypto.randomUUID(),who:m.role,text:m.content})):[]);
  useEffect(()=>{
    function receive(event) {
      const item = {...event.detail, id:crypto.randomUUID()};
      setItems(old=>[...old,item].slice(-100));
    }
    window.addEventListener('kairoz:bubble',receive);
    const clear=()=>setItems([]);
    window.addEventListener('kairoz:clear-chat',clear);
    return ()=>{window.removeEventListener('kairoz:bubble',receive);window.removeEventListener('kairoz:clear-chat',clear)};
  },[]);
  useEffect(()=>{
    const log=document.getElementById('chatlog');
    if(items.length && log) log.scrollTop=log.scrollHeight;
  },[items]);
  if (!items.length) return <div className="chat-suggestions">
    <span>Quick commands</span>
    {['What time is it?', 'Show my reminders', 'What can you do?'].map(command=>
      <button key={command} onClick={()=>window.dispatchEvent(new CustomEvent('kairoz:submit',{detail:command}))}>{command} <span aria-hidden="true">↗</span></button>)}
  </div>;
  return items.map(item=><div key={item.id} className={'bubble '+item.who}><small>{item.who==='user'?'You':'KAIROZ'}</small>{item.text}{item.who==='assistant'&&<><button className="small-link" onClick={()=>window.KairozDocuments.downloadMarkdown('KAIROZ response',item.text)}>Save as Markdown</button><CorrectionForm/></>}</div>);
}

function MissionPanel() {
  const [missions, setMissions] = useState(() => window.KairozMissions.load(localStorage));
  const [title, setTitle] = useState('');
  const [steps, setSteps] = useState('');
  const [error, setError] = useState('');
  const refresh = () => setMissions(window.KairozMissions.load(localStorage));
  function create(event) {
    event.preventDefault();
    try {
      window.KairozMissions.create(localStorage, title, steps.split('\n'));
      setTitle(''); setSteps(''); setError(''); refresh();
    } catch (e) { setError(e.message); }
  }
  return <section className="card" id="missions">
    <div className="cardhead"><div className="cardtitle">KAIROZ missions</div></div>
    <form onSubmit={create}>
      <label>Mission name<input style={{width:'100%'}} value={title} maxLength={120} required onChange={e=>setTitle(e.target.value)} /></label>
      <label>Steps, one per line<textarea style={{width:'100%',background:'#13121c',color:'inherit',border:'1px solid #ffffff30',borderRadius:10,padding:8,font:'inherit'}} rows={3} value={steps} required onChange={e=>setSteps(e.target.value)} /></label>
      <button className="btn" type="submit">Create mission</button>
      {error && <p role="alert">{error}</p>}
    </form>
    {missions.map(m=><section key={m.id} style={{marginTop:14,borderTop:'1px solid #ffffff20',paddingTop:10}}>
      <strong>{m.title} · {window.KairozMissions.progress(m)}/{m.steps.length}</strong>
      {m.steps.map((step,i)=><label key={i} style={{display:'flex',gap:8,alignItems:'baseline'}}>
        <input type="checkbox" checked={step.done} onChange={()=>{window.KairozMissions.toggle(localStorage,m.id,i);refresh()}} />{step.text}
      </label>)}
      <button className="small-link" onClick={()=>{if(confirm('Delete this mission?')){window.KairozMissions.remove(localStorage,m.id);refresh()}}}>Delete mission</button>
    </section>)}
  </section>;
}

function WorkspaceSearch() {
  const [enabled,setEnabled]=useState(false);
  const [query,setQuery]=useState('');
  const [result,setResult]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [history,setHistory]=useState([]);
  const [schedules,setSchedules]=useState([]),[interval,setIntervalValue]=useState(1440);
  function refreshSchedules() {
    fetch('/api/schedules').then(r=>r.json()).then(d=>setSchedules(d.schedules||[])).catch(()=>{});
  }
  async function schedule(action,id) {
    setError('');
    try {
      const r=await fetch('/api/schedules',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action,id,query,minutes:interval})});
      const data=await r.json();if(!r.ok)throw Error(data.error||'Schedule failed.');
      setSchedules(data.schedules);
    } catch(e){setError(e.message);}
  }
  function refreshHistory() {
    fetch('/api/mission-history').then(r=>r.json()).then(d=>setHistory(d.runs||[])).catch(()=>{});
  }
  useEffect(()=>{
    if(location.protocol==='http:' && ['127.0.0.1','localhost'].includes(location.hostname) && location.port==='3210')
      fetch('/api/mission-status').then(r=>r.json()).then(d=>{setEnabled(d.enabled);if(d.enabled){refreshHistory();refreshSchedules()}}).catch(()=>{});
  },[]);
  async function run(payload) {
    setBusy(true);setError('');
    try {
      const response=await fetch('/api/mission-run',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      const data=await response.json();
      if(!response.ok) throw Error(data.error||'Mission failed.');
      setResult(data);
    } catch(e) {setError(e.message);}
    finally {setBusy(false);refreshHistory();}
  }
  if(!enabled) return null;
  return <section className="card">
    <div className="cardhead"><div className="cardtitle">Workspace search mission</div></div>
    <p className="voice-note">Search the configured desktop workspace and save a report in its .kairoz folder.</p>
    <form onSubmit={e=>{e.preventDefault();run({query})}}>
      <label>Search phrase<input required maxLength={200} value={query} onChange={e=>setQuery(e.target.value)} style={{width:'100%'}}/></label>
      <button className="btn" disabled={busy}>{busy?'Running…':'Run search and save report'}</button>
    </form>
    <div>
      <label>Repeat while desktop server runs<select value={interval} onChange={e=>setIntervalValue(Number(e.target.value))}>
        <option value={60}>Hourly</option><option value={1440}>Daily</option>
      </select></label>
      <button className="btn" disabled={!query.trim()} onClick={()=>schedule('add')}>Schedule search</button>
      {schedules.map(item=><div key={item.id}>{item.query} · {item.minutes===60?'Hourly':'Daily'}
        <button className="small-link" onClick={()=>schedule('remove',item.id)}>Remove</button>
      </div>)}
    </div>
    {error && <p role="alert">{error}</p>}
    {result && <div aria-live="polite">
      <p>{result.status} · {result.completed.join(' → ')}</p>
      {result.report && <p>Report: {result.report}</p>}
      <ul>{result.matches.slice(0,20).map(m=><li key={m.file}>{m.file}:{m.line}</li>)}</ul>
      {result.status==='failed' && <button className="btn" disabled={busy} onClick={()=>run({id:result.id})}>Resume mission</button>}
    </div>}
    {history.length>0 && <details><summary>Mission history</summary>
      {history.map(item=><div key={item.id}>{item.query} · {item.status}
        {['running','failed'].includes(item.status) && <button className="small-link" disabled={busy} onClick={()=>run({id:item.id})}>Resume</button>}
      </div>)}
    </details>}
  </section>;
}

function DeviceReadings() {
  const [opened,setOpened]=useState(false);
  const [data,setData]=useState(null);
  const [failed,setFailed]=useState(false);
  const [threshold,setThreshold]=useState(()=>localStorage.getItem('kairoz-gpu-limit')||'');
  useEffect(()=>{
    if(!opened)return;
    let active=true,loading=false;
    const controller=new AbortController();
    async function refresh(){
      if(document.hidden||loading)return;
      loading=true;
      try{
        const response=await fetch('/api/telemetry',{signal:controller.signal});
        if(!response.ok)throw Error();
        const result=await response.json();
        if(active){setData(result);setFailed(false)}
      }catch{if(active){setData(null);setFailed(true)}}
      finally{loading=false}
    }
    refresh();
    const interval=setInterval(refresh,10000);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{active=false;controller.abort();clearInterval(interval);document.removeEventListener('visibilitychange',refresh)};
  },[opened]);
  const rate=value=>value===null?'Unavailable':value>=1048576?(value/1048576).toFixed(2)+' MiB/s':(value/1024).toFixed(1)+' KiB/s';
  return <details onToggle={e=>setOpened(e.currentTarget.open)}>
    <summary>GPU, battery and network</summary>
    {opened&&failed&&<p role="alert">Device readings unavailable.</p>}
    {opened&&!failed&&!data&&<p role="status">Reading device counters…</p>}
    {opened&&data&&<>
      <p className="voice-note">Updated {new Date(data.at).toLocaleTimeString()} · Refreshes while visible</p>
      {data.gpus?.length?data.gpus.map(g=><div key={g.index}>
        <strong>{g.name}</strong>
        <p>GPU load {g.load==null?'unavailable':g.load+'%'} · {g.temperature==null?'No temperature reading':g.temperature+' °C'}</p>
        {g.used!=null&&g.total>0&&<><progress aria-label="VRAM usage" max={g.total} value={g.used}/><div>{g.used} / {g.total} MiB VRAM</div></>}
        {threshold&&g.temperature!=null&&g.temperature>=Number(threshold)&&<p role="alert">GPU temperature reached your {threshold} °C alert level.</p>}
      </div>):<p>NVIDIA readings unavailable.</p>}
      {data.gpus?.some(g=>g.temperature!=null)&&<label>GPU alert while open
        <select value={threshold} onChange={e=>{setThreshold(e.target.value);localStorage.setItem('kairoz-gpu-limit',e.target.value)}}>
          <option value="">Off</option>{[60,65,70,75,80,85,90].map(x=><option key={x} value={x}>{x} °C</option>)}
        </select></label>}
      <h4>Battery capacity</h4>
      {data.batteries?.length?data.batteries.map((b,i)=><div key={i}>
        {b.capacityPercent!=null&&<strong>{b.capacityPercent}% of original design capacity</strong>}
        <p>Full charge {b.full??'—'} mWh · Design {b.design??'—'} mWh · Cycles {b.cycles??'—'}</p>
      </div>):<p>Battery data unavailable.</p>}
      <h4>Network traffic</h4>
      {data.network?.length?data.network.map((n,i)=><p key={i} style={{overflowWrap:'anywhere'}}>{n.name}<br/>↓ {rate(n.down)} · ↑ {rate(n.up)}</p>):<p>Network counters unavailable.</p>}
    </>}
  </details>;
}

function SystemMonitor() {
  const [gguf,setGguf]=useState(null);
  const [switchError,setSwitchError]=useState('');
  async function selectModel(name){
    setSwitchError('');
    try{
      const response=await fetch('/api/llama-model',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name})});
      const result=await response.json();
      if(!response.ok)throw Error(result.error);
      setGguf(result);
    }catch(error){setSwitchError(error.message)}
  }
  const [snapshot,setSnapshot]=useState(null);
  const [processes,setProcesses]=useState(null),[processError,setProcessError]=useState('');
  const [hardware,setHardware]=useState(null),[hardwareError,setHardwareError]=useState(''),[hardwareBusy,setHardwareBusy]=useState(false);
  const [runtime,setRuntime]=useState(null),[runtimeError,setRuntimeError]=useState('');
  const desktop=location.protocol==='http:' && ['127.0.0.1','localhost'].includes(location.hostname) && location.port==='3210';
  useEffect(()=>{
    if(!desktop) return;
    let active=true;
    async function refresh() {
      if(document.hidden) return;
      try {
        const response=await fetch('/api/system-status');
        if(!response.ok) throw Error();
        const data=await response.json();
        if(active) setSnapshot(data);
        const info=await fetch('/api/llama-runtime');
        if(info.ok){const local=await info.json();if(active)setGguf(local)}
      } catch { if(active) setSnapshot(null); }
    }
    refresh();
    inspectHardware();
    const timer=setInterval(refresh,5000);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',refresh)};
  },[desktop]);
  if(!desktop) return null;
  const percent=(used,total)=>total?Math.round(used/total*100):null;
  const metrics=snapshot?[
    ['CPU',snapshot.cpu],
    ['Memory',percent(snapshot.memory.total-snapshot.memory.free,snapshot.memory.total)],
    ['Workspace disk',snapshot.disk?percent(snapshot.disk.total-snapshot.disk.available,snapshot.disk.total):null]
  ]:[];
  async function loadProcesses() {
    try {
      const response=await fetch('/api/processes');const data=await response.json();
      if(!response.ok)throw Error(data.error||'Process diagnostics unavailable.');
      setProcesses(data.processes);setProcessError('');
    } catch(e){setProcessError(e.message);}
  }
  async function inspectHardware() {
    setHardwareBusy(true);setHardwareError('');
    try{const response=await fetch('/api/hardware');const data=await response.json();if(!response.ok)throw Error(data.error||'Hardware details unavailable.');setHardware(data);}
    catch(e){setHardwareError(e.message);}
    finally{setHardwareBusy(false);}
  }
  async function inspectRuntime() {
    try{const response=await fetch('/api/ollama-runtime');const data=await response.json();if(!response.ok)throw Error(data.error);setRuntime(data.models);setRuntimeError('');}
    catch(e){setRuntimeError(e.message||'Ollama runtime unavailable.');}
  }
  return <section className="card">
    <div className="cardhead"><div className="cardtitle">System monitor</div><span className="soon">LOCAL</span></div>
    {!snapshot && <p className="voice-note">System data unavailable.</p>}
    {metrics.map(([name,value])=><div key={name} style={{marginBottom:10}}>
      <div style={{display:'flex',justifyContent:'space-between'}}><span>{name}</span><span>{value===null?'Unavailable':value+'%'}</span></div>
      {value!==null && <progress aria-label={name} max="100" value={value} style={{width:'100%',accentColor:'#50e6ef'}}/>}
    </div>)}
    <DeviceReadings/>
    {gguf?.models?.length>1&&<details><summary>Switch local GGUF</summary>
      <p className="voice-note">The next reply loads the selected model. {gguf.persistent?'Your selection and previous model are remembered across restarts.':'This selection lasts until the server restarts.'}</p>
      <select aria-label="Installed GGUF model" disabled={!!gguf.active||gguf.loading} value={gguf.model} onChange={e=>selectModel(e.target.value)}>
        {gguf.models.map(name=><option key={name}>{name}</option>)}
      </select>
      {gguf.previous&&<button className="btn" disabled={!!gguf.active||gguf.loading} onClick={()=>selectModel(gguf.previous)}>Return to {gguf.previous}</button>}
      {switchError&&<p role="alert">{switchError}</p>}
    </details>}
    {gguf?.enabled&&<p className="voice-note" style={{overflowWrap:'anywhere'}}>llama.cpp · {gguf.model} · {gguf.device||'Default device'} · {gguf.loading?'Loading model':gguf.active?'Generating':gguf.loaded?'Loaded':'Ready to load'}</p>}
    <button className="btn" onClick={loadProcesses}>Inspect Windows processes</button>
    <button className="btn" disabled={hardwareBusy} onClick={inspectHardware}>{hardwareBusy?'Detecting hardware…':'Detect hardware'}</button>
    {hardwareError&&<p role="alert">{hardwareError}</p>}
    {hardware&&<details open><summary>Hardware details</summary><p>{hardware.platform} · {hardware.architecture}</p>
      <p>{hardware.cpu.model} · {hardware.cpu.logicalCores} logical cores</p><p>{(hardware.memoryBytes/1073741824).toFixed(1)} GiB RAM</p>
      {hardware.gpus.length?hardware.gpus.map((gpu,i)=><p key={i}>{gpu.name}{gpu.memoryBytes?' · '+(gpu.memoryBytes/1073741824).toFixed(1)+' GiB reported':''}{gpu.driver?' · driver '+gpu.driver:''}</p>):<p>No GPU information reported.</p>}
    </details>}
    <button className="btn" onClick={inspectRuntime}>Check Ollama GPU use</button>
    {runtimeError&&<p role="alert">{runtimeError}</p>}
    {runtime&&<details open><summary>Loaded Ollama models</summary>{runtime.length?runtime.map(model=><p key={model.name}>{model.name} · {(model.vramBytes/1073741824).toFixed(1)} GiB VRAM reported</p>):<p>No models currently loaded.</p>}</details>}
    {processError && <p role="status">{processError}</p>}
    {processes && <details open><summary>Highest cumulative CPU time</summary>
      {processes.map(p=><div key={p.id}>{p.name} · {Math.round(p.memory/1048576)} MiB · {p.cpuSeconds==null?'CPU unavailable':Math.round(p.cpuSeconds)+' CPU seconds'}</div>)}
    </details>}
  </section>;
}

function HomePanel() {
  const desktop=location.protocol==='http:' && ['127.0.0.1','localhost'].includes(location.hostname) && location.port==='3210';
  const [devices,setDevices]=useState(null),[error,setError]=useState('');
  const [busy,setBusy]=useState(false),[status,setStatus]=useState('');
  const [name,setName]=useState(''),[draft,setDraft]=useState({});
  const key='kairoz-home-routines-v1';
  const [routines,setRoutines]=useState(()=>{
    try{
      const rows=JSON.parse(localStorage.getItem(key)||'[]');
      return rows.filter(row=>typeof row?.name==='string'&&Array.isArray(row.steps)&&row.steps.every(
        step=>typeof step?.entity==='string'&&typeof step.on==='boolean')).slice(0,20);
    }catch{return []}
  });
  function save(rows){
    localStorage.setItem(key,JSON.stringify(rows));setRoutines(rows);
  }
  function createRoutine(event){
    event.preventDefault();
    const steps=Object.entries(draft).filter(([,value])=>value).map(([entity,value])=>({entity,on:value==='on'}));
    if(!name.trim()||!steps.length||steps.length>10)return setError('Choose a name and 1 to 10 actions.');
    if(routines.length>=20||routines.some(row=>row.name===name.trim()))return setError('Use a unique name. Up to 20 routines can be saved.');
    save([...routines,{name:name.trim(),steps}]);setDraft({});setName('');setError('');
  }
  async function refresh() {
    try {
      const response=await fetch('/api/home');const data=await response.json();
      if(!response.ok)throw Error(data.error||'Home Assistant unavailable.');
      setDevices(data.configured?data.entities:null);setError('');
    } catch(e){setError(e.message);}
  }
  useEffect(()=>{if(desktop)refresh();},[desktop]);
  async function run(steps) {
    const summary=steps.map(({entity,on})=>(on?'Turn on ':'Turn off ')+entity).join('\n');
    if(busy||!confirm(summary+'\n\nRun these actions?'))return;
    setBusy(true);setStatus('');setError('');
    try {
      const response=await fetch('/api/home',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({steps,confirmed:true})});
      if(!response.ok)throw Error('Device action unavailable. Check your allowed devices.');
      const {results}=await response.json(),failed=results.find(row=>!row.ok);
      setStatus(failed?'Stopped at '+failed.entity+'. '+(results.length-1)+' prior actions accepted. Check device states before retrying.':
        results.length+' actions accepted by Home Assistant.');
      await refresh();
    } catch(e){setError(e.message);}finally{setBusy(false)}
  }
  if(!desktop || (!devices && !error))return null;
  const controllable=(devices||[]).filter(device=>!/^((binary_)?sensor)\./.test(device.id));
  return <section className="card">
    <div className="cardhead"><div className="cardtitle">Smart home</div><button className="small-link" onClick={refresh}>Refresh</button></div>
    {error && <p role="alert">{error}</p>}
    {status&&<p role="status">{status}</p>}
    {devices?.map(device=><div key={device.id} style={{display:'flex',justifyContent:'space-between',gap:8,marginBottom:8,overflowWrap:'anywhere'}}>
      <span>{device.name} · {device.state} {device.unit}
        {device.current!=null&&<small> · Current {String(device.current)}°</small>}
        {device.target!=null&&<small> · Target {String(device.target)}°</small>}
      </span>
      {controllable.includes(device)&&<button className="btn" disabled={busy||['unknown','unavailable'].includes(device.state)}
        onClick={()=>run([{entity:device.id,on:device.state==='off'}])}>{device.state==='off'?'Turn on':'Turn off'}</button>}
    </div>)}
    {routines.map(row=><div key={row.name}>
      <button className="btn" disabled={busy} onClick={()=>run(row.steps)}>Run {row.name}</button>
      <button className="small-link" disabled={busy} onClick={()=>save(routines.filter(r=>r!==row))}>Remove</button>
    </div>)}
    {!!controllable.length&&<details><summary>Create routine</summary>
      <form onSubmit={createRoutine}>
        <label>Routine name<input required maxLength={60} value={name} onChange={e=>setName(e.target.value)}/></label>
        {controllable.map(d=><label key={d.id}>{d.name}
          <select value={draft[d.id]||''} onChange={e=>setDraft({...draft,[d.id]:e.target.value})}>
            <option value="">Skip</option><option value="on">Turn on</option><option value="off">Turn off</option>
          </select>
        </label>)}
        <button className="btn">Save routine</button>
      </form>
    </details>}
  </section>;
}

function SkillsPanel() {
  const desktop=location.protocol==='http:'&&['127.0.0.1','localhost'].includes(location.hostname)&&location.port==='3210';
  const [enabled,setEnabled]=useState(false),[items,setItems]=useState([]),[id,setId]=useState('');
  const [preview,setPreview]=useState(''),[name,setName]=useState(''),[content,setContent]=useState('');
  const [description,setDescription]=useState('');
  const [question,setQuestion]=useState(''),[result,setResult]=useState(''),[busy,setBusy]=useState(false);
  const request=useRef(null);
  async function refresh(){
    const r=await fetch('/api/skills'),data=await r.json();
    if(!r.ok)throw Error(data.error);
    setEnabled(data.enabled);setItems(data.skills);
  }
  useEffect(()=>{if(desktop)refresh().catch(()=>{});return ()=>request.current?.abort()},[desktop]);
  useEffect(()=>{
    setPreview('');
    if(!id)return;
    const controller=new AbortController();
    fetch('/api/skills?id='+encodeURIComponent(id),{signal:controller.signal}).then(async r=>{
      const data=await r.json();if(!r.ok)throw Error(data.error);setPreview(data.content);
    }).catch(e=>{if(e.name!=='AbortError')setResult(e.message)});
    return ()=>controller.abort();
  },[id]);
  async function save(event){
    event.preventDefault();setBusy(true);setResult('');
    try{
      const r=await fetch('/api/skills',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:name,content})});
      const data=await r.json();if(!r.ok)throw Error(data.error);
      await refresh();setId(data.id);setName('');setContent('');setResult('Skill saved.');
    }catch(e){setResult(e.message)}finally{setBusy(false)}
  }
  async function askAgents(task,skill){
    const controller=new AbortController();request.current=controller;
    const r=await fetch('/api/agents/run',{method:'POST',headers:{'Content-Type':'application/json'},signal:controller.signal,
      body:JSON.stringify({question:task,skill,model:window.KairozCore.settings(localStorage).model})});
    const data=await r.json();if(!r.ok)throw Error(data.error);
    return data.answer;
  }
  async function draft(){
    setBusy(true);setResult('Local agents are drafting your skill…');
    try{
      const answer=await askAgents('Write only the Markdown content of a reusable SKILL.md for this workflow. Include a title, when to use it, required inputs, numbered steps and how to check the result. Keep under 300 words. It guides local text responses only: do not claim scripts, files or external actions have run. Workflow description:\n'+description.trim());
      if(new TextEncoder().encode(answer).length>16000)throw Error('Draft is too large. Describe a smaller workflow.');
      setContent(answer);setResult('Draft ready. Review and edit the instructions, then Save new skill.');
    }catch(e){setResult(e.name==='AbortError'?'Stopped.':e.message)}finally{request.current=null;setBusy(false)}
  }
  async function run(event){
    event.preventDefault();setBusy(true);setResult('Local agents are preparing your workflow response…');
    try{setResult(await askAgents(question,id))}
    catch(e){setResult(e.name==='AbortError'?'Stopped.':e.message)}finally{request.current=null;setBusy(false)}
  }
  if(!enabled)return null;
  return <section className="card">
    <div className="cardhead"><div className="cardtitle">Local skills</div><button className="small-link" disabled={busy} onClick={()=>refresh().catch(e=>setResult(e.message))}>Refresh skills</button></div>
    <p className="voice-note">Save your workflow instructions as SKILL.md, then use them with local agents. Skills guide text responses; they do not run scripts or control apps.</p>
    <label>Saved skill<select aria-label="Saved skill" value={id} disabled={busy} onChange={e=>{setId(e.target.value);setResult('')}}>
      <option value="">Choose a skill</option>{items.map(item=><option key={item.id}>{item.id}</option>)}
    </select></label>
    {preview&&<><details><summary>Preview skill instructions</summary><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{preview}</pre></details>
      <form onSubmit={run}><label>Task for this skill<textarea aria-label="Task for this skill" required maxLength={2400} value={question} disabled={busy} onChange={e=>setQuestion(e.target.value)} style={{width:'100%'}}/></label>
        <button className="btn" disabled={busy}>Run skill with local agents</button>
      </form></>}
    <details><summary>Add a skill</summary><form onSubmit={save}>
      <label>Skill name<input required pattern="[a-z0-9][a-z0-9-]{0,59}" maxLength={60} value={name} disabled={busy} placeholder="study-helper" onChange={e=>setName(e.target.value)}/></label>
      <label>Describe a workflow<textarea aria-label="Describe a workflow" maxLength={1600} value={description} disabled={busy} placeholder="Help me revise a chapter with a short plan and practice questions" onChange={e=>setDescription(e.target.value)} style={{width:'100%'}}/></label>
      <button type="button" className="btn" disabled={busy||!description.trim()} onClick={draft}>Draft skill with local AI</button>
      <label>Import SKILL.md<input type="file" accept=".md,text/markdown,text/plain" disabled={busy} onChange={async e=>{
        const file=e.target.files?.[0];if(!file)return;
        if(file.size>16000){setResult('Choose a SKILL.md under 16 KB.');return}
        try{setContent(await file.text())}catch{setResult('Could not read this file.')}
      }}/></label>
      <label>Workflow instructions<textarea aria-label="Workflow instructions" required maxLength={16000} rows={5} value={content} disabled={busy} onChange={e=>setContent(e.target.value)} style={{width:'100%'}}/></label>
      <button className="btn" disabled={busy}>Save new skill</button>
    </form></details>
    {busy&&request.current&&<button type="button" className="small-link" onClick={()=>request.current.abort()}>Stop workflow</button>}
    {result&&<pre role="status" style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{result}</pre>}
  </section>;
}

function McpPanel() {
  const desktop=location.protocol==='http:'&&['127.0.0.1','localhost'].includes(location.hostname)&&location.port==='3210';
  const [enabled,setEnabled]=useState(false),[tools,setTools]=useState([]),[name,setName]=useState('');
  const [args,setArgs]=useState('{}'),[result,setResult]=useState(''),[busy,setBusy]=useState(false);
  useEffect(()=>{
    if(desktop)fetch('/api/mcp/status').then(r=>r.json()).then(d=>setEnabled(d.configured===true)).catch(()=>{});
  },[desktop]);
  async function list() {
    setBusy(true);setResult('');
    try {
      const r=await fetch('/api/mcp/tools'),data=await r.json();
      if(!r.ok)throw Error(data.error||'Could not list tools.');
      setTools(data.tools);setName(data.tools.find(t=>t.allowed)?.name||'');
    } catch(e){setResult(e.message);}finally{setBusy(false);}
  }
  async function call() {
    let parsed;
    try{parsed=JSON.parse(args);if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw Error();}
    catch{setResult('Enter a JSON object for arguments.');return;}
    if(!confirm('Run '+name+' with these arguments?'))return;
    setBusy(true);setResult('');
    try {
      const r=await fetch('/api/mcp/call',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({name,arguments:parsed,confirmed:true})}),data=await r.json();
      if(!r.ok)throw Error(data.error||'Tool call failed.');
      setResult(JSON.stringify(data.result,null,2));
    } catch(e){setResult(e.message);}finally{setBusy(false);}
  }
  if(!enabled)return null;
  const selected=tools.find(t=>t.name===name);
  return <section className="card">
    <div className="cardhead"><div className="cardtitle">MCP tools</div><button className="small-link" disabled={busy} onClick={list}>List tools</button></div>
    <p className="voice-note">Only tools allowed in desktop configuration can run.</p>
    {tools.length>0&&<label>Tool<select value={name} onChange={e=>{setName(e.target.value);setArgs('{}');setResult('');}}>
      <option value="">Select an allowed tool</option>{tools.filter(t=>t.allowed).map(t=><option key={t.name}>{t.name}</option>)}
    </select></label>}
    {selected&&<><p>{selected.description}</p><details><summary>Argument schema</summary><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify(selected.inputSchema,null,2)}</pre></details>
      <label>Arguments (JSON)<textarea value={args} maxLength={16000} onChange={e=>setArgs(e.target.value)} style={{width:'100%'}}/></label>
      <button className="btn" disabled={busy} onClick={call}>Run tool</button></>}
    {result&&<pre role="status" style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{result}</pre>}
  </section>;
}

function ConnectPanel() {
  const desktop=location.protocol==='http:' && ['127.0.0.1','localhost'].includes(location.hostname) && location.port==='3210';
  const [info,setInfo]=useState(null),[items,setItems]=useState([]),[error,setError]=useState('');
  async function refresh() {
    try {
      const data=await (await fetch('/api/connect-info')).json();setInfo(data);
      if(data.enabled) {
        const inbox=await (await fetch('/api/connect-inbox')).json();setItems(inbox.items||[]);
      }
    } catch(e){setError(e.message);}
  }
  useEffect(()=>{
    if(!desktop)return;
    refresh();const timer=setInterval(()=>{if(!document.hidden)refresh()},30000);
    return ()=>clearInterval(timer);
  },[desktop]);
  async function revoke() {
    if(!confirm('Revoke all paired device sessions?'))return;
    await fetch('/api/connect-revoke',{method:'POST'});refresh();
  }
  if(!desktop || !info?.enabled)return null;
  return <section className="card">
    <div className="cardhead"><div className="cardtitle">KAIROZ Connect</div></div>
    <p>Open <a href={info.url} target="_blank" rel="noreferrer">{info.url}</a> on your device.</p>
    <p>Pairing code <strong style={{color:'var(--cyan)',letterSpacing:'.15em'}}>{info.code}</strong></p>
    <button className="btn" onClick={revoke}>Revoke paired sessions</button>
    {error && <p role="alert">{error}</p>}
    <details><summary>Device inbox ({items.length})</summary>
      {items.map(item=><div key={item.id} style={{overflowWrap:'anywhere'}}>
        {item.name?<a href={'/api/connect-file?id='+encodeURIComponent(item.id)} download={item.name}>File: {item.name}</a>:'Task: '+item.text}<div className="voice-note">{item.created}</div>
      </div>)}
      <p className="voice-note">Files are saved in .kairoz/inbox inside the workspace.</p>
    </details>
  </section>;
}

function VisionPanel() {
  const desktop=location.protocol==='http:' && ['127.0.0.1','localhost'].includes(location.hostname) && location.port==='3210';
  const [image,setImage]=useState(''),[model,setModel]=useState('llava');
  const [prompt,setPrompt]=useState('Describe this image.'),[answer,setAnswer]=useState('');
  const [camera,setCamera]=useState(false),[busy,setBusy]=useState(false);
  const video=useRef(null),stream=useRef(null);
  function stop() {stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;setCamera(false);}
  useEffect(()=>()=>stream.current?.getTracks().forEach(t=>t.stop()),[]);
  function capture(source) {
    const width=source.videoWidth||source.width,height=source.videoHeight||source.height;
    if(!width||!height) throw Error('Image is not ready.');
    const scale=Math.min(1,1600/Math.max(width,height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.round(width*scale);canvas.height=Math.round(height*scale);
    canvas.getContext('2d').drawImage(source,0,0,canvas.width,canvas.height);
    setImage(canvas.toDataURL('image/jpeg',.85));setAnswer('');
  }
  async function startCamera() {
    try {
      stream.current=await navigator.mediaDevices.getUserMedia({video:true,audio:false});
      setCamera(true);
    } catch {setAnswer('Camera permission was denied or unavailable.');}
  }
  useEffect(()=>{if(camera && video.current) video.current.srcObject=stream.current;},[camera]);
  async function screen() {
    let sharing;
    try {
      sharing=await navigator.mediaDevices.getDisplayMedia({video:true,audio:false});
      const source=document.createElement('video');source.srcObject=sharing;source.muted=true;
      await source.play();capture(source);source.srcObject=null;
    } catch {setAnswer('Screen capture was cancelled or unavailable.');}
    finally {sharing?.getTracks().forEach(t=>t.stop());}
  }
  async function file(event) {
    const input=event.target,f=input.files[0];if(!f)return;
    try {
      if(!['image/png','image/jpeg','image/webp'].includes(f.type)||f.size>10000000) throw Error('Choose a PNG, JPEG or WebP image under 10 MB.');
      const bitmap=await createImageBitmap(f);capture(bitmap);bitmap.close();
    } catch(e){setAnswer(e.message);}
    finally{input.value='';}
  }
  async function analyze() {
    setBusy(true);setAnswer('');
    try {
      const r=await fetch('/api/vision',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({model,prompt,image:image.split(',')[1]})});
      const data=await r.json();if(!r.ok)throw Error(data.error||'Vision unavailable.');
      setAnswer(data.text||'The model returned no text.');
    } catch(e){setAnswer(e.message);}
    finally{setBusy(false);}
  }
  if(!desktop)return null;
  return <section className="card" id="vision">
    <div className="cardhead"><div className="cardtitle">Local vision</div><span className="soon">DESKTOP</span></div>
    <p className="voice-note">Capture an image with permission and analyze it using a local Ollama vision model.</p>
    <label>Vision model<input value={model} onChange={e=>setModel(e.target.value)}/></label>
    <label>Image file<input type="file" accept="image/png,image/jpeg,image/webp" onChange={file}/></label>
    <button className="btn" onClick={camera?stop:startCamera}>{camera?'Stop camera':'Start camera'}</button>
    {camera && <div><video ref={video} autoPlay muted playsInline style={{width:'100%'}}/>
      <button className="btn" onClick={()=>{try{capture(video.current)}catch(e){setAnswer(e.message)}finally{stop()}}}>Capture photo</button></div>}
    <button className="btn" onClick={screen}>Capture screen</button>
    {image && <div><img src={image} alt="Selected image for analysis" style={{width:'100%',borderRadius:8}}/>
      <label>Question<input value={prompt} maxLength={1000} onChange={e=>setPrompt(e.target.value)}/></label>
      <button className="btn" disabled={busy} onClick={analyze}>{busy?'Analyzing…':'Analyze locally'}</button>
      <button className="small-link" onClick={()=>{setImage('');setAnswer('')}}>Clear</button></div>}
    {answer && <p role="status" style={{whiteSpace:'pre-wrap'}}>{answer}</p>}
  </section>;
}

function StudioPanel() {
  const desktop=location.protocol==='http:' && ['127.0.0.1','localhost'].includes(location.hostname) && location.port==='3210';
  const [status,setStatus]=useState(null),[relative,setRelative]=useState(''),[title,setTitle]=useState('Reference composition');
  const [result,setResult]=useState(null),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[captionBusy,setCaptionBusy]=useState(false),[captionReady,setCaptionReady]=useState(false),[inspectionBusy,setInspectionBusy]=useState(false),[inspection,setInspection]=useState(null),[blenderBusy,setBlenderBusy]=useState(false),[blenderReady,setBlenderReady]=useState(false);
  const [colorBusy,setColorBusy]=useState(false),[colorReport,setColorReport]=useState(null);
  const [assetQuery,setAssetQuery]=useState(''),[assetData,setAssetData]=useState(null),[assetError,setAssetError]=useState(''),[assetBusy,setAssetBusy]=useState(false);
  useEffect(()=>{if(desktop)fetch('/api/studio/status').then(r=>r.json()).then(setStatus).catch(()=>{});},[desktop]);
  async function request(route,body) {
    const response=await fetch('/api/studio/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const data=await response.json();if(!response.ok)throw Error(data.error||'Studio operation failed.');return data;
  }
  async function prepare(event) {
    event.preventDefault();setBusy(true);setMessage('');setResult(null);setCaptionReady(false);setInspection(null);setColorReport(null);setBlenderReady(false);
    try {setResult(await request('prepare',{relative,title}));}
    catch(e){setMessage(e.message);}
    finally{setBusy(false);}
  }
  async function launch() {
    if(!confirm('Run this generated script in After Effects? It adds a composition to the active project.'))return;
    try{await request('launch',{id:result.id,confirmed:true});setMessage('Script sent to After Effects. Check the application for results.');}
    catch(e){setMessage(e.message);}
  }
  async function generateCaptions() {
    setCaptionBusy(true);setMessage('Local speech recognition is running…');
    try{await request('captions',{id:result.id,relative});setCaptionReady(true);setMessage('SRT captions are ready to download.');}
    catch(e){setMessage(e.message);}
    finally{setCaptionBusy(false);}
  }
  async function inspectVideo() {
    setInspectionBusy(true);setMessage('Checking black frames and freezes locally…');
    try{setInspection(await request('inspect',{id:result.id,relative}));setMessage('Video inspection is complete.');}
    catch(e){setMessage(e.message);}
    finally{setInspectionBusy(false);}
  }
  async function analyzeColor() {
    setColorBusy(true);setMessage('Measuring sample frames locally…');
    try{setColorReport(await request('color',{id:result.id,relative}));setMessage('Color measurements are ready. Review the suggestions before editing.');}
    catch(e){setMessage(e.message);}
    finally{setColorBusy(false);}
  }
  async function launchBlender() {
    if(!confirm('Run the generated script in Blender? It creates and renders a local 3D title project.'))return;
    setBlenderBusy(true);setMessage('Blender is building and rendering the scene…');
    try{await request('blender',{id:result.id,confirmed:true});setBlenderReady(true);setMessage('Blender project and render are ready.');}
    catch(e){setMessage(e.message);}
    finally{setBlenderBusy(false);}
  }
  async function scanAssets() {
    setAssetBusy(true);setAssetError('');
    try {const response=await fetch('/api/studio/assets?'+new URLSearchParams({query:assetQuery}));const data=await response.json();if(!response.ok)throw Error(data.error||'Asset scan failed.');setAssetData(data);}
    catch(e){setAssetError(e.message);}
    finally{setAssetBusy(false);}
  }
  if(!desktop||!status?.enabled)return null;
  const url=ext=>'/api/studio/artifact?'+new URLSearchParams({id:result.id,ext});
  return <section className="card">
    <div className="cardhead"><div className="cardtitle">KAIROZ Studio</div><span className="soon">DESKTOP</span></div>
    <p className="voice-note">Analyze a workspace video and generate an editable After Effects composition script.</p>
    <form onSubmit={prepare}>
      <label>Workspace video path<input required value={relative} onChange={e=>setRelative(e.target.value)} placeholder="assets/reference.mp4"/></label>
      <label>Composition title<input required maxLength={100} value={title} onChange={e=>setTitle(e.target.value)}/></label>
      <button className="btn" disabled={busy}>{busy?'Analyzing…':'Analyze and generate'}</button>
    </form>
    {result && <div>
      <p>{result.meta.width} × {result.meta.height} · {result.meta.fps.toFixed(2)} fps · {result.meta.duration.toFixed(1)} s</p>
      <p className="voice-note">{result.meta.cuts.length} editable shot layers. Scene detection covers the first 120 seconds.</p>
      {result.sheet && <img src={url('jpg')} alt="Video contact sheet" style={{width:'100%',borderRadius:8}}/>}
      {result.timeline && <p><a className="small-link" href={url('xml')} download="kairoz-reference-timeline.xml">Download Premiere-compatible editable timeline</a></p>}
      {result.blender&&<p><a className="small-link" href={url('py')} download="kairoz-title-scene.py">Download Blender scene script</a>{status.blender&&<> · <button className="btn" disabled={blenderBusy} onClick={launchBlender}>{blenderBusy?'Rendering…':'Create Blender scene'}</button></>}</p>}
      {blenderReady&&<p><a className="small-link" href={url('blend')} download="kairoz-title-scene.blend">Download editable Blender project</a> · <a className="small-link" href={url('png')} download="kairoz-title-render.png">Download render</a></p>}
      {status.captions && <p><button className="btn" disabled={captionBusy} onClick={generateCaptions}>{captionBusy?'Transcribing locally…':'Generate local captions'}</button>{captionReady&&<> · <a className="small-link" href={url('srt')} download="kairoz-captions.srt">Download SRT captions</a></>}</p>}
      <p><button className="btn" disabled={inspectionBusy} onClick={inspectVideo}>{inspectionBusy?'Inspecting locally…':'Inspect video quality'}</button>{inspection&&<> <span>{inspection.blackCount} black-frame spans · {inspection.freezeCount} freeze spans</span> · <a className="small-link" href={url('json')} download="kairoz-video-inspection.json">Download report</a></>}</p>
      <p><button className="btn" disabled={colorBusy} onClick={analyzeColor}>{colorBusy?'Analyzing color…':'Get color grading suggestions'}</button></p>
      {colorReport&&<div><p>Average luminance {colorReport.averageLuminance} · average saturation {colorReport.averageSaturation} · {colorReport.samples} sample frames</p>{colorReport.advice.map(item=><p className="voice-note" key={item}>{item}</p>)}</div>}
      {result.warning && <p>{result.warning}</p>}
      <a className="small-link" href={url('jsx')} download="kairoz-composition.jsx">Download AE script</a>
      {status.afterEffects && <button className="btn" onClick={launch}>Run in After Effects</button>}
    </div>}
    {message && <p role="status">{message}</p>}
    <details style={{marginTop:18}}>
      <summary className="cardtitle" style={{cursor:'pointer'}}>Project asset library</summary>
      <p className="voice-note">Index media and creative project files inside the configured workspace.</p>
      <div style={{display:'flex',gap:8,flexWrap:'wrap'}}><input aria-label="Search project assets" value={assetQuery} maxLength={100} onChange={e=>setAssetQuery(e.target.value)} placeholder="Filter by file path"/><button className="btn" disabled={assetBusy} onClick={scanAssets}>{assetBusy?'Scanning…':'Scan workspace'}</button></div>
      {assetError&&<p role="alert">{assetError}</p>}
      {assetData&&<><p>{assetData.assets.length} assets{assetData.truncated?' · showing first 1000':''}</p><div style={{display:'grid',gap:8,maxHeight:320,overflow:'auto'}}>{assetData.assets.map(item=><div key={item.path} style={{padding:'8px 0',borderBottom:'1px solid var(--line)',overflowWrap:'anywhere'}}><span>{item.path}</span><small style={{display:'block',opacity:.7}}>{item.type} · {new Intl.NumberFormat().format(item.bytes)} bytes · {new Date(item.modified).toLocaleDateString()}</small></div>)}</div>{!assetData.assets.length&&<p>No matching assets found.</p>}</>}
    </details>
  </section>;
}

function FocusSession() {
  const api=window.KairozProductivity;
  const [session,setSession]=useState(()=>api.focusLoad(localStorage));
  const [open,setOpen]=useState(false),[task,setTask]=useState(session.task||''),[minutes,setMinutes]=useState(session.duration/60),[error,setError]=useState('');
  useEffect(()=>{
    if(session.status!=='running')return;
    const timer=setInterval(()=>setSession(api.focusLoad(localStorage)),1000);
    return ()=>clearInterval(timer);
  },[session.status]);
  useEffect(()=>{
    if(!open)return;
    const close=event=>{if(event.key==='Escape')setOpen(false)};
    window.addEventListener('keydown',close);return ()=>window.removeEventListener('keydown',close);
  },[open]);
  const clock=String(Math.floor(session.remaining/60)).padStart(2,'0')+':'+String(session.remaining%60).padStart(2,'0');
  function start() {
    try{setSession(session.status==='paused'?api.focusResume(localStorage):api.focusStart(localStorage,{task,minutes:Number(minutes)}));setError('');}
    catch(e){setError(e.message);}
  }
  function reset(){setSession(api.focusReset(localStorage));setTask('');setMinutes(25);setError('');}
  return <div style={{marginTop:14}}>
    <button className="btn" onClick={()=>setOpen(true)}>{session.status==='running'?'Focus session · '+clock:'Open focus session'}</button>
    {open&&<div className="modal-bg open" role="dialog" aria-modal="true" aria-labelledby="focusTitle" onClick={event=>{if(event.target===event.currentTarget)setOpen(false)}}>
      <section className="modal"><h2 id="focusTitle">Focus session</h2>
        <label>Task<input value={task} maxLength={100} disabled={['running','paused'].includes(session.status)} onChange={event=>setTask(event.target.value)} placeholder="What are you working on?"/></label>
        <label>Minutes<input type="number" min="1" max="90" value={minutes} disabled={['running','paused'].includes(session.status)} onChange={event=>setMinutes(event.target.value)}/></label>
        <p role="timer" style={{fontSize:36,fontVariantNumeric:'tabular-nums'}}>{clock}</p>
        {session.status==='done'&&<p role="status">Focus session complete.</p>}
        {session.status==='running'?<button className="btn" onClick={()=>setSession(api.focusPause(localStorage))}>Pause</button>:<button className="btn" onClick={start}>{session.status==='paused'?'Resume':'Start'}</button>}
        <button className="btn" onClick={reset}>Reset</button><button className="btn" onClick={()=>setOpen(false)}>Close</button>
        {error&&<p role="alert">{error}</p>}
      </section>
    </div>}
  </div>;
}

function ProductivityPanel() {
  const api=window.KairozProductivity;
  const [items,setItems]=useState(()=>api.load(localStorage));
  const [type,setType]=useState('todo'),[text,setText]=useState('');
  const [amount,setAmount]=useState(''),[currency,setCurrency]=useState('INR');
  const [due,setDue]=useState(''),[proactive,setProactive]=useState(()=>localStorage.getItem('kairoz-suggestions-enabled')==='1');
  const [now,setNow]=useState(()=>Date.now());
  useEffect(()=>{
    if(!proactive)return;
    const timer=setInterval(()=>setNow(Date.now()),60000);
    return ()=>clearInterval(timer);
  },[proactive]);
  const [error,setError]=useState('');
  const [briefing,setBriefing]=useState(null);
  const refresh=()=>{setItems(api.load(localStorage));setBriefing(null)};
  function submit(event) {
    event.preventDefault();
    try {api.add(localStorage,{type,text,amount,currency,due:type==='todo'?due:undefined});setText('');setAmount('');setDue('');setError('');refresh();}
    catch(e){setError(e.message);}
  }
  const format=(cents,code)=>new Intl.NumberFormat(undefined,{style:'currency',currency:code}).format(cents/100);
  const briefingText=briefing?[
    'Open to-dos: '+briefing.openTodos,'Completed today: '+briefing.completedToday,'Saved notes: '+briefing.notes,
    'Expenses today: '+(Object.entries(briefing.expenses).map(([code,cents])=>format(cents,code)).join(', ')||'None logged'),
    ...(briefing.openTasks.length?['Open tasks:',...briefing.openTasks.map(task=>'- '+task)]:[])
  ].join('\n'):'';
  return <section className="card" id="productivity">
    <div className="cardhead"><div className="cardtitle">Personal workspace</div></div>
    <form onSubmit={submit}>
      <label>Entry type<select value={type} onChange={e=>setType(e.target.value)}>
        <option value="todo">To-do</option><option value="note">Note</option><option value="expense">Expense</option>
      </select></label>
      <label>Text<input required maxLength={1000} value={text} onChange={e=>setText(e.target.value)} style={{width:'100%'}}/></label>
      {type==='todo'&&<label>Due date (optional)<input type="datetime-local" value={due} onChange={e=>setDue(e.target.value)}/></label>}
      {type==='expense' && <div>
        <label>Amount<input required inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)}/></label>
        <label>Currency<select value={currency} onChange={e=>setCurrency(e.target.value)}>
          {['INR','USD','EUR','GBP'].map(c=><option key={c}>{c}</option>)}
        </select></label>
      </div>}
      <button className="btn">Add entry</button>
      {error && <p role="alert">{error}</p>}
    </form>
    <div style={{marginTop:14}}>
      <label><input type="checkbox" checked={proactive} onChange={e=>{
        const enabled=e.target.checked;setProactive(enabled);setNow(Date.now());
        localStorage.setItem('kairoz-suggestions-enabled',enabled?'1':'0');
      }}/> Show local suggestions</label>
      {proactive&&<div><p className="voice-note">Based on task due dates and recent completion times on this device.</p>
        {api.suggestions(localStorage,now).length?api.suggestions(localStorage,now).map((s,i)=><p key={i}>
          {s.kind==='due'?(s.overdue?'Overdue: ':'Due soon: ')+s.text+' · '+new Date(s.due).toLocaleString():
            'You often finish tasks around '+String(s.hour).padStart(2,'0')+':00. Consider a focus session then.'}
        </p>):<p>No suggestions yet.</p>}
      </div>}
    </div>
    <div style={{marginTop:14}}><button className="btn" onClick={()=>setBriefing(api.dailySummary(localStorage))}>Generate daily briefing</button>
      {briefing&&<div><p className="voice-note">Daily briefing · {briefing.date}</p><pre style={{whiteSpace:'pre-wrap',font:'inherit',overflowWrap:'anywhere'}}>{briefingText}</pre><button className="small-link" onClick={()=>window.KairozDocuments.downloadMarkdown('Daily briefing '+briefing.date,briefingText)}>Save briefing as Markdown</button></div>}
    </div>
    <FocusSession/>
    <div style={{maxHeight:260,overflow:'auto'}}>
      {items.map(item=><div key={item.id} style={{display:'flex',gap:8,alignItems:'baseline',marginTop:8}}>
        {item.type==='todo' && <input aria-label={'Complete '+item.text} type="checkbox" checked={item.done}
          onChange={()=>{api.toggle(localStorage,item.id);refresh()}}/>}
        <span style={{flex:1,overflowWrap:'anywhere',textDecoration:item.done?'line-through':undefined}}>
          {item.type==='expense'?format(item.cents,item.currency)+' · ':item.type==='note'?'Note · ':''}{item.text}
          {item.due&&<small> · Due {new Date(item.due).toLocaleString()}</small>}
        </span>
        <button className="small-link" onClick={()=>{api.remove(localStorage,item.id);refresh()}}>Remove</button>
      </div>)}
    </div>
  </section>;
}

function SemanticSearch({docs}){
  const [query,setQuery]=useState(''),[model,setModel]=useState('embeddinggemma');
  const [results,setResults]=useState([]),[status,setStatus]=useState('');
  const current=useRef(null);
  const [busy,setBusy]=useState(false);
  function clear(){
    current.current?.abort();current.current=null;
    setResults([]);setStatus('');setBusy(false);
  }
  useEffect(()=>{
    clear();
    window.addEventListener('kairoz:memory-changed',clear);
    window.addEventListener('storage',clear);
    return ()=>{
      current.current?.abort();
      window.removeEventListener('kairoz:memory-changed',clear);
      window.removeEventListener('storage',clear);
    };
  },[docs]);
  if(location.protocol!=='http:'||!['127.0.0.1','localhost'].includes(location.hostname)||location.port!=='3210')return null;
  async function search(event){
    event.preventDefault();clear();
    const core=window.KairozCore;
    const entries=core.settings(localStorage).memory?
      core.memories(localStorage).map(text=>({name:'Saved memory',text})):[];
    for(const doc of docs){
      for(let i=0;i<doc.text.length;i+=1050){
        const text=doc.text.slice(i,i+1200).trim();
        if(text)entries.push({name:doc.name,offset:i,text});
        if(i+1200>=doc.text.length)break;
      }
    }
    if(!entries.length){setStatus('Add a document or enable saved memories first.');return}
    const controller=new AbortController();current.current=controller;setBusy(true);
    const matches=[];
    try{
      for(let i=0;i<entries.length;i+=40){
        const batch=entries.slice(i,i+40);
        setStatus('Searching passages '+(i+1)+'–'+(i+batch.length)+' of '+entries.length);
        const response=await fetch('/api/semantic-search',{method:'POST',signal:controller.signal,
          headers:{'Content-Type':'application/json'},body:JSON.stringify({query:query.trim(),model:model.trim(),items:batch.map(item=>item.text)})});
        const data=await response.json();
        if(!response.ok)throw Error(data.error);
        for(const row of data.ranked)matches.push({...batch[row.index],score:row.score});
      }
      if(controller.signal.aborted)return;
      setResults(matches.sort((a,b)=>b.score-a.score).slice(0,5));
      setStatus('Closest matches from '+entries.length+' passages. Scores measure similarity.');
    }catch(error){if(!controller.signal.aborted)setStatus(error.message)}
    finally{if(current.current===controller){current.current=null;setBusy(false)}}
  }
  return <details onToggle={e=>{if(!e.currentTarget.open)clear()}}>
    <summary>Search documents and memories by meaning</summary>
    <p className="voice-note">Sends your query, documents and enabled memories to Ollama on this PC. Requires an installed local embedding model.</p>
    <form onSubmit={search}>
      <label>Embedding model<input list="ollamaModels" required maxLength={100} value={model} onChange={e=>{clear();setModel(e.target.value)}}/></label>
      <label>Find a passage<input required maxLength={2000} value={query} onChange={e=>{clear();setQuery(e.target.value)}}/></label>
      <button disabled={busy||!query.trim()} className="btn">Search by meaning</button>
      {(busy||results.length>0)&&<button type="button" className="small-link" onClick={clear}>{busy?'Cancel':'Clear results'}</button>}
    </form>
    <p role="status">{status}</p>
    {results.map((item,i)=><details key={i}>
      <summary>{item.name} · {item.score.toFixed(3)}</summary>
      <p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{item.text}</p>
    </details>)}
  </details>;
}

function DocumentsPanel() {
  const [docs, setDocs] = useState(() => window.KairozKnowledge.load(localStorage));
  const [error, setError] = useState('');
  const refresh = () => setDocs(window.KairozKnowledge.load(localStorage));
  async function importFile(event) {
    const input = event.target, file = input.files[0];
    if (!file) return;
    try {
      if (!/\.(txt|md|csv|json)$/i.test(file.name) || file.size > 200000) throw Error('Choose a text file under 200 KB.');
      window.KairozKnowledge.add(localStorage, file.name, await file.text());
      setError(''); refresh();
    } catch (e) { setError(e.message); }
    finally { input.value = ''; }
  }
  return <section className="card" id="documents">
    <div className="cardhead"><div className="cardtitle">Local documents</div></div>
    <SemanticSearch docs={docs}/>
    <p className="voice-note">Text files are stored unencrypted in this browser. Cloud fallback can send matching excerpts.</p>
    <label>Add text document<input type="file" accept=".txt,.md,.csv,.json,text/plain" onChange={importFile} style={{width:'100%'}} /></label>
    {error && <p role="alert">{error}</p>}
    {docs.map(doc=><div key={doc.name}>{doc.name} <button className="small-link" onClick={()=>{window.KairozKnowledge.remove(localStorage,doc.name);refresh()}}>Remove</button></div>)}
  </section>;
}

function ReminderModal() {
  return <div className="modal-bg" id="modalBg" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
    <form className="modal" id="reminderForm">
      <h2 id="modalTitle">Add a reminder</h2><p>It will be saved in this browser on this device.</p>
      <div className="field"><label htmlFor="reminderTitle">What should I remind you about?</label><input id="reminderTitle" required maxLength={90} placeholder="e.g. Call the dentist"/></div>
      <div className="field"><label htmlFor="reminderTime">When?</label><input id="reminderTime" type="datetime-local" required/></div>
      <div className="modal-actions"><button type="button" className="btn" id="cancelModal">Cancel</button><button className="btn primary">Save reminder</button></div>
    </form>
  </div>;
}

function BackupControls() {
  const [password,setPassword]=useState('');
  const [message,setMessage]=useState('');
  async function download() {
    try {
      const data=await window.KairozBackup.exportData(localStorage,password);
      const url=URL.createObjectURL(new Blob([data],{type:'application/json'}));
      const a=document.createElement('a');a.href=url;a.download='kairoz-backup.json';a.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);setPassword('');setMessage('Encrypted backup downloaded.');
    } catch(e){setMessage(e.message);}
  }
  async function restore(event) {
    const input=event.target,file=input.files[0];if(!file)return;
    try {
      if(file.size>8000000) throw Error('Backup is too large.');
      const data=await window.KairozBackup.decrypt(await file.text(),password);
      if(!confirm('Replace matching local data with this backup?')) return;
      window.KairozBackup.restore(localStorage,data);
      window.dispatchEvent(new Event('kairoz:memory-changed'));
      setPassword('');setMessage('Backup restored. Reload to display restored data.');
      window.dispatchEvent(new Event('kairoz:reminders'));
    } catch(e){setMessage(e.message);}
    finally{input.value='';}
  }
  return <div className="field">
    <strong>Encrypted backup</strong>
    <div className="voice-note">Protect memories, documents, missions, reminders and personal entries with a passphrase.</div>
    <label>Passphrase<input type="password" autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 12 characters"/></label>
    <button type="button" className="btn" onClick={download}>Download backup</button>
    <label>Restore backup<input type="file" accept=".json,application/json" onChange={restore}/></label>
    {message && <p role="status">{message}</p>}
  </div>;
}

function ReminderCards() {
  function read() {
    try {
      return JSON.parse(localStorage.getItem('aura-reminders-v1') || '[]')
        .filter(x=>new Date(x.time)>new Date(Date.now()-86400000))
        .sort((a,b)=>new Date(a.time)-new Date(b.time));
    } catch { return []; }
  }
  const [items,setItems] = useState(read);
  useLayoutEffect(()=>{
    const refresh=()=>setItems(read());
    window.addEventListener('kairoz:reminders',refresh);
    const clock=setInterval(refresh,15000);
    return ()=>{clearInterval(clock);window.removeEventListener('kairoz:reminders',refresh)};
  },[]);
  const time=v=>new Intl.DateTimeFormat(undefined,{hour:'numeric',minute:'2-digit'}).format(new Date(v));
  const date=v=>new Date(v).toDateString()===new Date().toDateString()?'Today':
    new Intl.DateTimeFormat(undefined,{weekday:'short',month:'short',day:'numeric'}).format(new Date(v));
  const upcoming=items.filter(item=>Date.parse(item.time)>Date.now());
  const next=upcoming[0];
  const today=items.filter(item=>date(item.time)==='Today');
  return <>
    <section className="card" id="reminders">
      <div className="cardhead"><div className="cardtitle">Coming up</div><button className="small-link" id="addTop">+ Add reminder</button></div>
      {next?<div className="next"><div className="timebox">{time(next.time)}</div><div><div className="event-name">{next.title}</div><div className="event-meta">{date(next.time)}</div></div></div>:
        <div className="empty">Nothing scheduled yet. Add a reminder to get started.</div>}
      {upcoming.length>0&&<details><summary>Manage upcoming reminders ({upcoming.length})</summary>
        {upcoming.map(item=><div key={item.id} style={{marginTop:12,overflowWrap:'anywhere'}}>
          <div>{item.title}</div>
          <div className="event-meta">{new Date(item.time).toLocaleString()}</div>
          <button className="small-link" onClick={()=>window.KairozDocuments.addToCalendar(item)}>
            {window.AuraNative?.openCalendar?'Open in calendar':'Download calendar event'} · 30 min
          </button>
          <button className="small-link" onClick={()=>window.dispatchEvent(new CustomEvent('kairoz:delete-reminder',{detail:item.id}))}>Remove</button>
        </div>)}
      </details>}
    </section>
    <section className="card">
      <div className="cardhead"><div className="cardtitle">Today</div><div id="todayLabel" style={{fontSize:12,color:'var(--muted)'}}/></div>
      <div className="events" id="events">{today.length?today.map(item=><div className="event" key={item.id}>
        <div className="event-time">{time(item.time)}</div><div><div className="event-name">{item.title}
          <button className="delete" aria-label={'Delete '+item.title} onClick={()=>window.dispatchEvent(new CustomEvent('kairoz:delete-reminder',{detail:item.id}))}>×</button>
        </div><div className="event-meta">{date(item.time)}</div></div>
      </div>):<div className="empty">Your day is clear. Add reminders whenever you like.</div>}</div>
    </section>
  </>;
}

function VoiceShortcuts() {
  const api=window.KairozCore;
  const [rows,setRows]=useState(()=>api.shortcuts(localStorage));
  const [phrase,setPhrase]=useState(''),[action,setAction]=useState('briefing'),[notice,setNotice]=useState('');
  const names={time:'Current time',reminders:'Next reminder',briefing:'Daily briefing',tasks:'Open tasks',expenses:'Expenses today'};
  function change(key,value){
    try{
      setRows(api.setShortcut(localStorage,key,value));
      setNotice(value?'Shortcut saved.':'Shortcut removed.');
      if(value)setPhrase('');
    }catch(error){setNotice(error.message)}
  }
  return <details className="field">
    <summary>Custom voice commands</summary>
    <p className="voice-note">Say the phrase with the mic button or type it in chat. Saving the same phrase changes its action.</p>
    <form onSubmit={e=>{e.preventDefault();change(phrase,action)}}>
      <label>My phrase<input required value={phrase} maxLength={80} placeholder="Innaikku enna plan" onChange={e=>setPhrase(e.target.value)}/></label>
      <label>Read aloud<select value={action} onChange={e=>setAction(e.target.value)}>
        {Object.entries(names).map(([key,label])=><option key={key} value={key}>{label}</option>)}
      </select></label>
      <button className="btn">Save shortcut</button>
    </form>
    {notice&&<div role="status">{notice}</div>}
    {rows.map(row=><div key={row.phrase} style={{overflowWrap:'anywhere'}}>{row.phrase} · {names[row.action]}
      <button type="button" className="small-link" onClick={()=>change(row.phrase,null)}>Remove</button>
    </div>)}
  </details>;
}

function SettingsModal() {
  return <div className="modal-bg" id="settingsBg" role="dialog" aria-modal="true" aria-labelledby="settingsTitle">
    <section className="modal settings-modal">
      <h2 id="settingsTitle">KAIROZ settings</h2>
      <div className="field"><label htmlFor="localModel">Local chat model</label><input id="localModel" list="ollamaModels" placeholder="llama3.2 or auto"/><datalist id="ollamaModels"><option value="auto"/></datalist>
        <div className="voice-note">On desktop, auto uses an installed Ollama chat model or configured llama.cpp. Choose llama.cpp to use the local GGUF file directly. Browser chat requires local Ollama access.</div></div>
      <div className="field"><label htmlFor="replyLanguage">KAIROZ reply language</label><select id="replyLanguage" defaultValue="tanglish"><option value="tanglish">Tanglish</option></select></div>
      <div className="field"><label htmlFor="replyStyle">KAIROZ reply style</label><select id="replyStyle" defaultValue="balanced"><option value="balanced">Balanced</option><option value="concise">Concise</option><option value="detailed">Detailed</option><option value="warm">Warm</option></select></div>
      <div className="field"><label><input type="checkbox" id="cloudConsent"/> Allow cloud fallback</label>
        <div className="voice-note">When enabled, chat, matching document excerpts and enabled memories may be sent to the selected cloud provider if local AI is unavailable. The web default is OVHcloud.</div></div>
      <div className="field"><label><input type="checkbox" id="cacheConsent"/> Cache repeated local answers</label><div className="voice-note">Identical requests can reuse a local answer for 60 seconds while this page is open.</div></div>
      <div className="field" id="desktopProviderField" hidden>
        <label htmlFor="cloudProvider">Desktop cloud provider</label>
        <select id="cloudProvider" defaultValue="ovh">
          <option value="ovh">OVHcloud</option><option value="openai">OpenAI</option>
          <option value="gemini">Gemini</option><option value="claude">Claude</option>
          <option value="deepseek">DeepSeek</option><option value="grok">Grok</option>
        </select>
        <button type="button" className="btn" id="installModel">Install selected Ollama model</button>
        <p className="voice-note" id="modelInstallStatus" role="status"/>
        <div className="voice-note" id="providerStatus">Configure provider keys on the desktop backend.</div>
      </div>
      <div className="field"><label><input type="checkbox" id="memoryConsent"/> Enable local memory</label>
        <div className="voice-note">Use “remember …” to save a fact. Browser storage is not encrypted.</div>
        <label><input type="checkbox" id="memoryVersionsConsent"/> Keep local memory versions</label>
        <div className="voice-note">Keep up to ten previous versions. Disabling this option deletes the versions.</div>
        <button type="button" className="btn" id="clearMemory">Delete saved memories</button><div id="memoryList" className="voice-note"/>
        <div id="memoryVersionsList" className="voice-note"/>
        <button type="button" className="btn" id="saveAI">Save AI settings</button></div>
      <div className="field"><label><input type="checkbox" id="historyConsent"/> Save conversation history on this device</label>
        <div className="voice-note">History is stored unencrypted and may be included in AI requests.</div>
        <button type="button" className="btn" id="clearHistory">Delete conversation history</button></div>
      <p>Choose your voice and save people you want to call or message by name.</p>
      <div className="field"><label htmlFor="voiceSelect">Voice</label><select id="voiceSelect" aria-describedby="voiceHelp" defaultValue=""><option value="">Prefer Tamil female voice</option></select>
        <div className="voice-note" id="voiceHelp">Voice choices depend on your browser and device.</div></div>
      <div className="field"><label className="range-label" htmlFor="voiceRate"><span>Speaking rate</span><output id="rateValue" className="range-value">1.00×</output></label>
        <input id="voiceRate" type="range" min=".75" max="1.25" step=".05" defaultValue="1"/></div>
      <div className="field"><label className="range-label" htmlFor="voicePitch"><span>Pitch</span><output id="pitchValue" className="range-value">1.06</output></label>
        <input id="voicePitch" type="range" min=".75" max="1.25" step=".05" defaultValue="1.05"/></div>
      <div className="field"><label>Contact shortcuts</label><div className="contact-grid">
        <input id="contactName" autoComplete="name" placeholder="Contact name"/><input id="contactPhone" autoComplete="tel" inputMode="tel" placeholder="Phone number"/>
        <button type="button" className="btn primary" id="saveContact">Save contact</button>
        <button type="button" className="btn" id="deviceContactsBtn">Use phone contacts</button></div><div className="contact-list" id="contactList"/></div>
      <div className="field"><label>Hands-free mode</label><div className="voice-note">Always-on “Hey Kairoz” needs the Android companion and visible microphone notification. This browser version listens only while open.</div>
        {window.AuraNative?.dictate&&<>
          <label><input type="checkbox" defaultChecked={localStorage.getItem('kairoz-offline-mic')==='1'} onChange={e=>localStorage.setItem('kairoz-offline-mic',e.target.checked?'1':'0')}/> Offline mic input only</label>
          <p className="voice-note">For the mic button, requires Android 12+ with an installed English (India) speech model. Cloud answers and hands-free listening have separate settings.</p>
          <button type="button" className="btn" onClick={()=>window.AuraNative.stopBackgroundAssistant()}>Stop hands-free listening</button>
        </>}
        <button type="button" className="btn" id="nativeListenBtn">Start hands-free listening</button></div>
      <VoiceShortcuts/>
      <BackupControls/>
      <div className="settings-actions"><button type="button" className="btn" id="voiceDefaults">Reset voice</button>
        <button type="button" className="btn" id="previewVoice">Preview</button><button type="button" className="btn primary" id="saveVoice">Save voice</button></div>
    </section>
  </div>;
}

flushSync(()=>{
  const root = document.getElementById('kairozWorkspace');
  if (root) createRoot(root).render(<div style={{display:'contents'}}><SystemMonitor/><SkillsPanel/><McpPanel/><ConnectPanel/><HomePanel/><VisionPanel/><StudioPanel/><DocumentsPanel/><WorkspaceSearch/><MissionPanel/><ProductivityPanel/></div>);
  const composer = document.getElementById('chatComposer');
  const log = document.getElementById('chatlog');
  const modals = document.getElementById('kairozModals');
  const reminders = document.getElementById('kairozReminders');
  if (reminders) createRoot(reminders).render(<div style={{display:'contents'}}><ReminderCards/></div>);
  if (modals) createRoot(modals).render(<><ReminderModal/><SettingsModal/></>);
  if (composer) createRoot(composer).render(<ChatComposer/>);
  if (log) createRoot(log).render(<ChatBubbles/>);
});
