const fs=require('node:fs/promises');
const path=require('node:path');
const valid=id=>typeof id==='string'&&/^[a-z0-9][a-z0-9-]{0,59}$/.test(id);
async function directory(env,create=false){
  if(!env.KAIROZ_WORKSPACE)throw Error('Workspace is not configured.');
  const root=await fs.realpath(env.KAIROZ_WORKSPACE);
  let current=root;
  for(const part of ['.kairoz','skills']){
    current=path.join(current,part);
    if(create)await fs.mkdir(current).catch(error=>{if(error.code!=='EEXIST')throw error});
    const info=await fs.lstat(current);
    if(!info.isDirectory()||info.isSymbolicLink())throw Error('Unsafe skill folder.');
  }
  return current;
}
async function read(env,id){
  if(!valid(id))throw Error('Invalid skill name.');
  const root=await directory(env),folder=path.join(root,id);
  const info=await fs.lstat(folder);
  if(!info.isDirectory()||info.isSymbolicLink())throw Error('Unsafe skill folder.');
  const file=path.join(folder,'SKILL.md'),stat=await fs.lstat(file);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.size>16000)throw Error('Skill file is unavailable or too large.');
  const content=await fs.readFile(file,'utf8');
  validate(content);
  return {id,content};
}
function validate(content){
  if(typeof content!=='string'||!content.trim()||content.includes('\0')||Buffer.byteLength(content)>16000)
    throw Error('Use a nonempty SKILL.md under 16 KB.');
}
async function list(env){
  let root;
  try{root=await directory(env)}catch(error){if(error.code==='ENOENT')return [];throw error}
  const entries=(await fs.readdir(root,{withFileTypes:true})).filter(e=>e.isDirectory()&&!e.isSymbolicLink()&&valid(e.name)).sort((a,b)=>a.name.localeCompare(b.name));
  const skills=[];
  for(const entry of entries.slice(0,50)){
    try{const skill=await read(env,entry.name);skills.push({id:skill.id})}catch{}
  }
  return skills;
}
async function create(env,id,content){
  if(!valid(id))throw Error('Use lowercase letters, numbers and hyphens for the skill name.');
  validate(content);
  const root=await directory(env,true);
  if((await fs.readdir(root)).length>=50)throw Error('The workspace supports up to 50 skills.');
  const folder=path.join(root,id);
  await fs.mkdir(folder); // Existing skills are never overwritten.
  try{await fs.writeFile(path.join(folder,'SKILL.md'),content,{flag:'wx',mode:0o600})}
  catch(error){await fs.rmdir(folder).catch(()=>{});throw error}
  return {id};
}
module.exports={list,read,create};
