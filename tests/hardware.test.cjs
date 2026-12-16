const test=require('node:test');
const assert=require('node:assert/strict');
const {hardware}=require('../backend/system-status.cjs');
test('hardware detection reports NVIDIA details and CPU memory',async()=>{
  const data=await hardware({platform:'win32',runner:async(command,args)=>{
    assert.equal(command,'nvidia-smi');assert.ok(args[0].startsWith('--query-gpu='));
    return {stdout:'Example GPU, 8192, 555.1\n'};
  }});
  assert.equal(data.gpus[0].memoryBytes,8192*1048576);
  assert.equal(data.gpuSource,'NVIDIA driver');
  assert.ok(data.cpu.logicalCores>0&&data.memoryBytes>0);
});
test('hardware detection falls back to Windows display adapters',async()=>{
  const data=await hardware({platform:'win32',runner:async(command)=>{
    if(command==='nvidia-smi')throw Error('missing');
    assert.equal(command,'powershell.exe');
    return {stdout:JSON.stringify({Name:'Example Display',AdapterRAM:1024,DriverVersion:'1'})};
  }});
  assert.equal(data.gpus[0].name,'Example Display');
  assert.equal(data.gpuSource,'Windows display adapter');
});
