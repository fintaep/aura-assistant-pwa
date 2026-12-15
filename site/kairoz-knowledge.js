(function(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.KairozKnowledge = api;
})(globalThis, function() {
  const key = 'kairoz-documents-v1';
  function load(storage) {
    try {
      const data = JSON.parse(storage.getItem(key) || '[]');
      return Array.isArray(data) ? data.filter(d => d && typeof d.name === 'string' && typeof d.text === 'string').slice(0,20) : [];
    } catch { return []; }
  }
  function add(storage, name, text) {
    name = name.trim().slice(0,120);
    text = text.trim();
    if (!name || !text || text.length > 50000) throw Error('Choose a nonempty text file under 50,000 characters.');
    const docs = load(storage).filter(d => d.name !== name);
    if (docs.length >= 20) throw Error('Delete a document before adding another.');
    storage.setItem(key, JSON.stringify([...docs, {name, text}]));
  }
  function remove(storage, name) {
    storage.setItem(key, JSON.stringify(load(storage).filter(d => d.name !== name)));
  }
  function search(storage, query) {
    const words = [...new Set(query.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || [])];
    if (!words.length) return [];
    return load(storage).flatMap(doc => {
      const chunks = doc.text.match(/[\s\S]{1,1200}/g) || [];
      return chunks.map(text => {
        const lower = text.toLowerCase();
        return {name:doc.name, text, score:words.filter(w => lower.includes(w)).length};
      });
    }).filter(c => c.score > 0).sort((a,b) => b.score - a.score).slice(0,3);
  }
  return {load, add, remove, search};
});
