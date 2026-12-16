const os=require('node:os');
const fs=require('node:fs/promises');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const run=promisify(execFile);
function cpuTimes() {
  return os.cpus().reduce((sum,cpu)=>{
    sum.idle+=cpu.times.idle;
    sum.total+=Object.values(cpu.times).reduce((a,b)=>a+b,0);
    return sum;
  },{idle:0,total:0});
}
function createMonitor(env=process.env) {
  let previous=cpuTimes();
  return async function snapshot() {
    const current=cpuTimes(), total=current.total-previous.total, idle=current.idle-previous.idle;
    previous=current;
    let disk=null;
    if(env.KAIROZ_WORKSPACE) {
      try {
        const stat=await fs.statfs(env.KAIROZ_WORKSPACE);
        disk={total:stat.blocks*stat.bsize,available:stat.bavail*stat.bsize};
      } catch {}
    }
    return {cpu:total>0?Math.max(0,Math.min(100,Math.round((1-idle/total)*100))):null,
      memory:{total:os.totalmem(),free:os.freemem()},disk,uptime:Math.floor(os.uptime())};
  };
}
async function processes() {
  if(process.platform!=='win32') throw Error('Process diagnostics require Windows.');
  const command='[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; '+
    'Get-Process | Sort-Object -Property CPU -Descending | Select-Object -First 15 -Property Id,ProcessName,CPU,WorkingSet64 | ConvertTo-Json -Compress';
  try {
    const {stdout}=await run('powershell.exe',['-NoProfile','-NonInteractive','-Command',command],
      {timeout:10000,maxBuffer:128000,windowsHide:true});
    const data=JSON.parse(stdout.replace(/^\uFEFF/,''));
    return (Array.isArray(data)?data:[data]).map(p=>({id:p.Id,name:p.ProcessName,
      cpuSeconds:p.CPU??null,memory:p.WorkingSet64}));
  } catch {throw Error('Process diagnostics unavailable.');}
}
async function hardware({runner=run,platform=process.platform}={}) {
  let gpus=[],gpuSource=null;
  try {
    const {stdout}=await runner('nvidia-smi',['--query-gpu=name,memory.total,driver_version','--format=csv,noheader,nounits'],
      {timeout:10000,maxBuffer:128000,windowsHide:true});
    gpus=stdout.trim().split(/\r?\n/).filter(Boolean).map(line=>{
      const parts=line.split(',').map(s=>s.trim()),driver=parts.pop(),memory=Number(parts.pop());
      return {name:parts.join(', '),memoryBytes:Number.isFinite(memory)?memory*1048576:null,driver};
    }).filter(g=>g.name);
    if(gpus.length)gpuSource='NVIDIA driver';
  } catch {}
  if(!gpus.length&&platform==='win32')try {
    const command='[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; '+
      'Get-CimInstance Win32_VideoController | Select-Object Name,AdapterRAM,DriverVersion | ConvertTo-Json -Compress';
    const {stdout}=await runner('powershell.exe',['-NoProfile','-NonInteractive','-Command',command],
      {timeout:10000,maxBuffer:128000,windowsHide:true});
    const data=JSON.parse(stdout.replace(/^\uFEFF/,''));
    gpus=(Array.isArray(data)?data:[data]).filter(g=>g?.Name).map(g=>({name:g.Name,memoryBytes:Number(g.AdapterRAM)||null,driver:g.DriverVersion||null}));
    if(gpus.length)gpuSource='Windows display adapter';
  } catch {}
  const cpus=os.cpus();
  return {platform,architecture:os.arch(),cpu:{model:cpus[0]?.model||'Unknown',logicalCores:cpus.length},memoryBytes:os.totalmem(),gpus,gpuSource};
}
module.exports={createMonitor,processes,hardware};
