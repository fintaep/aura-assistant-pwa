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
module.exports={createMonitor,processes};
