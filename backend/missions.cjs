const fs=require('node:fs/promises');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const extensions=new Set(['.txt','.md','.js','.jsx','.ts','.tsx','.json','.css','.html','.kt','.py','.cjs','.mjs','.yml','.yaml']);
const activeRuns=new Set();
async function workspace(env) {
  if(!env.KAIROZ_WORKSPACE) throw Error('Set KAIROZ_WORKSPACE to an approved project folder.');
  const root=await fs.realpath(env.KAIROZ_WORKSPACE);
  if(!(await fs.stat(root)).isDirectory()) throw Error('Workspace must be a directory.');
  const state=path.join(root,'.kairoz');
  await fs.mkdir(state,{recursive:true});
  const info=await fs.lstat(state);
  if(!info.isDirectory() || info.isSymbolicLink()) throw Error('Unsafe workspace state directory.');
  return {root,state};
}
async function writeState(state,name,data) {
  const temp=path.join(state,randomUUID()+'.tmp');
  await fs.writeFile(temp,data,{flag:'wx',mode:0o600});
  await fs.rename(temp,path.join(state,name));
}
async function scan(root) {
  const files=[];
  async function walk(dir,depth) {
    if(depth>6 || files.length>=500) return;
    const entries=await fs.readdir(dir,{withFileTypes:true});
    for(const entry of entries.sort((a,b)=>a.name.localeCompare(b.name))) {
      if(files.length>=500) break;
      if(entry.name.startsWith('.') || ['node_modules','build','dist','vendor'].includes(entry.name) || entry.isSymbolicLink()) continue;
      const full=path.join(dir,entry.name);
      if(entry.isDirectory()) await walk(full,depth+1);
      else if(entry.isFile() && extensions.has(path.extname(entry.name).toLowerCase())) files.push(path.relative(root,full));
    }
  }
  await walk(root,0);
  return files;
}
async function list(env=process.env) {
  if(!env.KAIROZ_WORKSPACE) return [];
  const root=await fs.realpath(env.KAIROZ_WORKSPACE);
  const state=path.join(root,'.kairoz');
  const info=await fs.lstat(state).catch(()=>null);
  if(!info || !info.isDirectory() || info.isSymbolicLink()) return [];
  const names=(await fs.readdir(state)).filter(n=>/^[0-9a-f-]{36}\.json$/.test(n)).slice(0,100);
  const runs=[];
  for(const name of names) {
    try {
      const file=path.join(state,name), stat=await fs.lstat(file);
      if(!stat.isFile() || stat.isSymbolicLink() || stat.size>1000000) continue;
      const run=JSON.parse(await fs.readFile(file,'utf8'));
      if(run.id+'.json'===name && typeof run.query==='string')
        runs.push({id:run.id,query:run.query,status:run.status,created:run.created});
    } catch {}
  }
  return runs.sort((a,b)=>String(b.created).localeCompare(String(a.created))).slice(0,10);
}
async function execute(input,env=process.env) {
  const id=input?.id;
  if(id && (typeof id!=='string'||!/^[0-9a-f-]{36}$/.test(id)))throw Error('Invalid mission ID.');
  const key=id?path.resolve(env.KAIROZ_WORKSPACE||'.')+'|'+id:null;
  if(key&&activeRuns.has(key))throw Error('Mission is already running.');
  if(key)activeRuns.add(key);
  try{return await executeRun(input,env);}finally{if(key)activeRuns.delete(key);}
}
async function executeRun({query,id},env) {
  const {root,state}=await workspace(env);
  let run;
  if(id) {
    if(!/^[0-9a-f-]{36}$/.test(id)) throw Error('Invalid mission ID.');
    const file=path.join(state,id+'.json'), info=await fs.lstat(file);
    if(!info.isFile() || info.isSymbolicLink()) throw Error('Unsafe mission state.');
    run=JSON.parse(await fs.readFile(file,'utf8'));
    if(run.id!==id || typeof run.query!=='string' || run.query.length>200 || !Array.isArray(run.completed) ||
      (run.completed.includes('scan')&&(!Array.isArray(run.files)||run.files.length>500||run.files.some(f=>typeof f!=='string'))))
      throw Error('Invalid mission state.');
  } else {
    if(typeof query!=='string' || !query.trim() || query.length>200) throw Error('Enter a search phrase under 200 characters.');
    run={id:randomUUID(),query:query.trim(),created:new Date().toISOString(),completed:[],status:'running'};
  }
  const checkpoint=()=>writeState(state,run.id+'.json',JSON.stringify(run,null,2));
  run.status='running';delete run.error;await checkpoint();
  try {
    if(!run.completed.includes('scan')) {
      run.files=await scan(root);run.completed.push('scan');await checkpoint();
    }
    if(!run.completed.includes('search')) {
      const cursor=Number.isInteger(run.searchCursor)&&run.searchCursor>=0&&run.searchCursor<=run.files.length?run.searchCursor:0;
      if(!cursor || !Array.isArray(run.matches)) {run.matches=[];run.searchCursor=0;}
      for(let i=run.searchCursor;i<run.files.length;i++) {
        const relative=run.files[i];
        // Advance only after this file has been processed, so an interrupted read is retried.
        async function advance(){run.searchCursor=i+1;if(run.searchCursor%10===0)await checkpoint();}
        const full=path.resolve(root,relative);
        const rel=path.relative(root,full);
        if(rel.startsWith('..') || path.isAbsolute(rel)) {await advance();continue;}
        const actual=await fs.realpath(full).catch(()=>null);
        if(!actual || actual!==full) {await advance();continue;}
        const info=await fs.stat(full);
        if(!info.isFile() || info.size>262144) {await advance();continue;}
        const lines=(await fs.readFile(full,'utf8')).split(/\r?\n/);
        const line=lines.findIndex(s=>s.toLowerCase().includes(run.query.toLowerCase()));
        if(line>=0) run.matches.push({file:relative,line:line+1});
        await advance();
      }
      run.completed.push('search');await checkpoint();
    }
    if(!run.completed.includes('report')) {
      const report=['# KAIROZ workspace search','', 'Query: '+run.query,'',
        'Files inspected: '+run.files.length,'',...run.matches.map(m=>'- '+m.file+':'+m.line)].join('\n');
      await writeState(state,run.id+'.md',report);
      run.completed.push('report');await checkpoint();
    }
    run.status='completed';await checkpoint();
  } catch {
    run.status='failed';run.error='Workspace operation failed. Check file permissions and resume.';await checkpoint();
  }
  return {id:run.id,status:run.status,completed:run.completed,matches:run.matches||[],error:run.error,
    report:run.completed.includes('report')?'.kairoz/'+run.id+'.md':null};
}
module.exports={execute,list,workspace,writeState};
