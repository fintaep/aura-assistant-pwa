import React, {useEffect, useLayoutEffect, useState} from 'react';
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
    function receive(event) {
      const item = {...event.detail, id:crypto.randomUUID()};
      setItems(old=>[...old,item].slice(-100));
    }
    window.addEventListener('kairoz:bubble',receive);
    return ()=>window.removeEventListener('kairoz:bubble',receive);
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
  return items.map(item=><div key={item.id} className={'bubble '+item.who}><small>{item.who==='user'?'You':'KAIROZ'}</small>{item.text}</div>);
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
    return ()=>window.removeEventListener('kairoz:reminders',refresh);
  },[]);
  const time=v=>new Intl.DateTimeFormat(undefined,{hour:'numeric',minute:'2-digit'}).format(new Date(v));
  const date=v=>new Date(v).toDateString()===new Date().toDateString()?'Today':
    new Intl.DateTimeFormat(undefined,{weekday:'short',month:'short',day:'numeric'}).format(new Date(v));
  const next=items[0];
  return <>
    <section className="card" id="reminders">
      <div className="cardhead"><div className="cardtitle">Coming up</div><button className="small-link" id="addTop">+ Add reminder</button></div>
      {next?<div className="next"><div className="timebox">{time(next.time)}</div><div><div className="event-name">{next.title}</div><div className="event-meta">{date(next.time)}</div></div></div>:
        <div className="empty">Nothing scheduled yet. Add a reminder to get started.</div>}
    </section>
    <section className="card">
      <div className="cardhead"><div className="cardtitle">Today</div><div id="todayLabel" style={{fontSize:12,color:'var(--muted)'}}/></div>
      <div className="events" id="events">{items.length?items.slice(0,4).map(item=><div className="event" key={item.id}>
        <div className="event-time">{time(item.time)}</div><div><div className="event-name">{item.title}
          <button className="delete" aria-label={'Delete '+item.title} onClick={()=>window.dispatchEvent(new CustomEvent('kairoz:delete-reminder',{detail:item.id}))}>×</button>
        </div><div className="event-meta">{date(item.time)}</div></div>
      </div>):<div className="empty">Your day is clear. Add reminders whenever you like.</div>}</div>
    </section>
  </>;
}

function SettingsModal() {
  return <div className="modal-bg" id="settingsBg" role="dialog" aria-modal="true" aria-labelledby="settingsTitle">
    <section className="modal settings-modal">
      <h2 id="settingsTitle">KAIROZ settings</h2>
      <div className="field"><label htmlFor="localModel">Local Ollama model</label><input id="localModel" placeholder="llama3.2"/>
        <div className="voice-note">Run Ollama on this device and allow this site’s origin. Browser security settings may restrict local access.</div></div>
      <div className="field"><label><input type="checkbox" id="cloudConsent"/> Allow cloud fallback</label>
        <div className="voice-note">When enabled, chat, matching document excerpts and enabled memories may be sent to the selected cloud provider if local AI is unavailable. The web default is OVHcloud.</div></div>
      <div className="field" id="desktopProviderField" hidden>
        <label htmlFor="cloudProvider">Desktop cloud provider</label>
        <select id="cloudProvider" defaultValue="ovh">
          <option value="ovh">OVHcloud</option><option value="openai">OpenAI</option>
          <option value="gemini">Gemini</option><option value="claude">Claude</option>
          <option value="deepseek">DeepSeek</option><option value="grok">Grok</option>
        </select>
        <div className="voice-note" id="providerStatus">Configure provider keys on the desktop backend.</div>
      </div>
      <div className="field"><label><input type="checkbox" id="memoryConsent"/> Enable local memory</label>
        <div className="voice-note">Use “remember …” to save a fact. Browser storage is not encrypted.</div>
        <button type="button" className="btn" id="clearMemory">Delete saved memories</button><div id="memoryList" className="voice-note"/>
        <button type="button" className="btn" id="saveAI">Save AI settings</button></div>
      <p>Choose your voice and save people you want to call or message by name.</p>
      <div className="field"><label htmlFor="voiceSelect">Voice</label><select id="voiceSelect" aria-describedby="voiceHelp" defaultValue=""><option value="">System default</option></select>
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
        <button type="button" className="btn" id="nativeListenBtn">Start hands-free listening</button></div>
      <div className="settings-actions"><button type="button" className="btn" id="voiceDefaults">Reset voice</button>
        <button type="button" className="btn" id="previewVoice">Preview</button><button type="button" className="btn primary" id="saveVoice">Save voice</button></div>
    </section>
  </div>;
}

flushSync(()=>{
  const root = document.getElementById('kairozWorkspace');
  if (root) createRoot(root).render(<div style={{display:'contents'}}><DocumentsPanel/><MissionPanel/></div>);
  const composer = document.getElementById('chatComposer');
  const log = document.getElementById('chatlog');
  const modals = document.getElementById('kairozModals');
  const reminders = document.getElementById('kairozReminders');
  if (reminders) createRoot(reminders).render(<div style={{display:'contents'}}><ReminderCards/></div>);
  if (modals) createRoot(modals).render(<><ReminderModal/><SettingsModal/></>);
  if (composer) createRoot(composer).render(<ChatComposer/>);
  if (log) createRoot(log).render(<ChatBubbles/>);
});
