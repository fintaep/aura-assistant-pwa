import React, {useEffect, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';

function ChatComposer() {
  const [text, setText] = useState('');
  return <form className="chatbar" onSubmit={event=>{
    event.preventDefault();
    if (!text.trim()) return;
    window.dispatchEvent(new CustomEvent('kairoz:submit',{detail:text}));
    setText('');
  }}>
    <input id="chatInput" value={text} onChange={event=>setText(event.target.value)}
      placeholder="Type a message to KAIROZ…" aria-label="Message KAIROZ" autoComplete="off" />
    <button className="send" aria-label="Send message"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m5 12 14-7-5 14-3-6-6-1Z" strokeLinejoin="round"/><path d="m11 13 4-4" strokeLinecap="round"/></svg></button>
  </form>;
}

function ChatBubbles() {
  const [items, setItems] = useState([]);
  useEffect(()=>{
    const timers = new Set();
    function receive(event) {
      const item = {...event.detail, id:crypto.randomUUID()};
      setItems(old=>[...old,item].slice(-4));
      const timer = setTimeout(()=>{setItems(old=>old.filter(x=>x.id!==item.id));timers.delete(timer)},9000);
      timers.add(timer);
    }
    window.addEventListener('kairoz:bubble',receive);
    return ()=>{window.removeEventListener('kairoz:bubble',receive);timers.forEach(clearTimeout)};
  },[]);
  return items.map(item=><div key={item.id} className={'bubble '+item.who}>{item.text}</div>);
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
  return <section className="card">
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
  return <section className="card">
    <div className="cardhead"><div className="cardtitle">Local documents</div></div>
    <p className="voice-note">Text files are stored unencrypted in this browser. Cloud fallback can send matching excerpts.</p>
    <label>Add text document<input type="file" accept=".txt,.md,.csv,.json,text/plain" onChange={importFile} style={{width:'100%'}} /></label>
    {error && <p role="alert">{error}</p>}
    {docs.map(doc=><div key={doc.name}>{doc.name} <button className="small-link" onClick={()=>{window.KairozKnowledge.remove(localStorage,doc.name);refresh()}}>Remove</button></div>)}
  </section>;
}

const root = document.getElementById('kairozWorkspace');
if (root) createRoot(root).render(<div style={{display:'contents'}}><DocumentsPanel/><MissionPanel/></div>);
flushSync(()=>{
  const composer = document.getElementById('chatComposer');
  const log = document.getElementById('chatlog');
  if (composer) createRoot(composer).render(<ChatComposer/>);
  if (log) createRoot(log).render(<ChatBubbles/>);
});
