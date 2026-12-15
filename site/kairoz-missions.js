(function(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.KairozMissions = api;
})(globalThis, function() {
  const key = 'kairoz-missions-v1';
  function load(storage) {
    try {
      const data = JSON.parse(storage.getItem(key) || '[]');
      return Array.isArray(data) ? data.filter(m => m && typeof m.id === 'string' &&
        typeof m.title === 'string' && Array.isArray(m.steps) &&
        m.steps.every(s => s && typeof s.text === 'string' && typeof s.done === 'boolean')).slice(0,100) : [];
    } catch { return []; }
  }
  function save(storage, missions) { storage.setItem(key, JSON.stringify(missions)); }
  function create(storage, title, steps) {
    title = title.trim().slice(0,120);
    const clean = steps.map(s => s.trim().slice(0,300)).filter(Boolean).slice(0,30);
    if (!title || !clean.length) throw Error('Enter a mission name and at least one step.');
    const missions = load(storage);
    if (missions.length >= 100) throw Error('Delete an old mission first.');
    const mission = {id:crypto.randomUUID(), title, created:new Date().toISOString(),
      steps:clean.map(text => ({text, done:false}))};
    save(storage, [mission, ...missions]);
    return mission;
  }
  function toggle(storage, id, index) {
    const missions = load(storage);
    const step = missions.find(m => m.id === id)?.steps[index];
    if (!step) throw Error('Step not found.');
    step.done = !step.done;
    save(storage, missions);
  }
  function remove(storage, id) { save(storage, load(storage).filter(m => m.id !== id)); }
  function progress(mission) { return mission.steps.filter(s => s.done).length; }
  return {load, create, toggle, remove, progress};
});
