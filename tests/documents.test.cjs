const test=require('node:test');
const assert=require('node:assert/strict');
const docs=require('../site/kairoz-documents.js');
test('Markdown document creation keeps a safe heading and full answer',()=>{
  assert.equal(docs.markdown('KAIROZ response\n# injected','First line\n\nSecond line'),'# KAIROZ response # injected\n\nFirst line\n\nSecond line\n');
  assert.throws(()=>docs.markdown('', 'Text'),/title and document text/);
  assert.throws(()=>docs.markdown('Title','x'.repeat(50001)),/50,000 characters/);
});
