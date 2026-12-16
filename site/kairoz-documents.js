(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.KairozDocuments=api;
})(globalThis,function(){
  function markdown(title,body) {
    title=String(title||'').trim().replace(/[\r\n]+/g,' ').slice(0,100);
    body=String(body||'').trim();
    if(!title||!body||body.length>50000)throw Error('Enter a title and document text under 50,000 characters.');
    return '# '+title+'\n\n'+body+'\n';
  }
  function downloadMarkdown(title,body) {
    const contents=markdown(title,body),blob=new Blob([contents],{type:'text/markdown;charset=utf-8'});
    const url=URL.createObjectURL(blob),link=document.createElement('a');
    link.href=url;link.download='kairoz-response-'+new Date().toISOString().slice(0,10)+'.md';
    link.click();setTimeout(()=>URL.revokeObjectURL(url),0);
    return link.download;
  }
  return {markdown,downloadMarkdown};
});
