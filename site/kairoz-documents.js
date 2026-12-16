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
  function calendarEvent(item) {
    const start=new Date(item.time);
    const stamp=d=>d.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
    const escape=value=>String(value).replace(/\\/g,'\\\\').replace(/\r\n?|\n/g,'\\n').replace(/[,;]/g,'\\$&');
    const encoder=new TextEncoder();
    function fold(line) {
      let result='',length=0;
      for(const char of line){
        const size=encoder.encode(char).length;
        if(length+size>75){result+='\r\n ';length=1}
        result+=char;length+=size;
      }
      return result;
    }
    return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//KAIROZ//Reminders//EN','BEGIN:VEVENT',
      'UID:'+escape(item.id)+'@kairoz.local','DTSTAMP:'+stamp(new Date()),'DTSTART:'+stamp(start),
      'DURATION:PT30M','SUMMARY:'+escape(item.title),'END:VEVENT','END:VCALENDAR',''].map(fold).join('\r\n');
  }
  function addToCalendar(item) {
    if(window.AuraNative?.openCalendar){window.AuraNative.openCalendar(item.title,Date.parse(item.time));return}
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([calendarEvent(item)],{type:'text/calendar;charset=utf-8'}));
    link.download='kairoz-event.ics';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  }
  return {markdown,downloadMarkdown,calendarEvent,addToCalendar};
});
