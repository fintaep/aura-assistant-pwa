const {promisify}=require('node:util');
const run=promisify(require('node:child_process').execFile);
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const options={windowsHide:true,timeout:12000,maxBuffer:256000};
function number(value){
  return value!=null&&String(value).trim()!==''&&Number.isFinite(Number(value))?Number(value):null;
}
async function graphics(){
  const {stdout}=await run('nvidia-smi',['--query-gpu=index,name,utilization.gpu,temperature.gpu,memory.used,memory.total','--format=csv,noheader,nounits'],options);
  return stdout.trim().split(/\r?\n/).filter(Boolean).map(line=>{
    const columns=line.split(',').map(s=>s.trim());
    const [load,temperature,used,total]=columns.splice(-4).map(number);
    const index=columns.shift();
    return {index,name:columns.join(', '),load,temperature,used,total};
  });
}
async function traffic(){
  if(process.platform!=='win32')return [];
  const script='[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-CimInstance Win32_PerfFormattedData_Tcpip_NetworkInterface | Select-Object Name,BytesReceivedPersec,BytesSentPersec | ConvertTo-Json -Compress';
  const {stdout}=await run('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],options);
  const rows=JSON.parse(stdout.trim()||'[]');
  return [rows].flat().filter(Boolean).map(row=>({name:row.Name,down:number(row.BytesReceivedPersec),up:number(row.BytesSentPersec)}))
    .sort((a,b)=>b.down+b.up-a.down-a.up).slice(0,12);
}
async function battery(){
  if(process.platform!=='win32')return [];
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'kairoz-battery-'));
  const file=path.join(dir,'battery.xml');
  try{
    await run('powercfg.exe',['/batteryreport','/xml','/output',file,'/duration','1'],options);
    const bytes=await fs.readFile(file);
    const xml=bytes.toString(bytes[0]===255||bytes[1]===0?'utf16le':'utf8');
    const rows=[];
    for(const [block] of xml.matchAll(/<Battery(?:\s[^>]*)?>[\s\S]*?<\/Battery>/g)){
      const read=key=>number(block.match(new RegExp('<'+key+'>(\\d+)</'+key+'>'))?.[1]);
      const design=read('DesignCapacity'),full=read('FullChargeCapacity'),cycles=read('CycleCount');
      if(design||full||cycles!==null)rows.push({design,full,cycles,capacityPercent:design&&full?Math.round(1000*full/design)/10:null});
    }
    return rows;
  } finally {
    await fs.rm(file,{force:true});
    await fs.rmdir(dir);
  }
}
function cached(read,ttl){
  let pending,expires=0;
  return ()=>{
    if(!pending||Date.now()>=expires){
      expires=Infinity;
      pending=read().catch(()=>null).finally(()=>{expires=Date.now()+ttl});
    }
    return pending;
  };
}
const readGpu=cached(graphics,4000),readNetwork=cached(traffic,8000),readBattery=cached(battery,600000);
async function telemetry(){
  const [gpus,network,batteries]=await Promise.all([readGpu(),readNetwork(),readBattery()]);
  return {gpus,network,batteries,at:Date.now()};
}
module.exports={telemetry};
