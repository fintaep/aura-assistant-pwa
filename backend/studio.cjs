const fs=require('node:fs/promises');
const path=require('node:path');
const {execFile,spawn}=require('node:child_process');
const {promisify}=require('node:util');
const {randomUUID}=require('node:crypto');
const {createHash}=require('node:crypto');
const {pathToFileURL}=require('node:url');
const {workspace}=require('./missions.cjs');
const run=promisify(execFile);
const videoExt=new Set(['.mp4','.mov','.m4v','.avi','.mkv','.webm']);
const assetTypes={
  video:new Set(['.mp4','.mov','.m4v','.avi','.mkv','.webm']),
  image:new Set(['.png','.jpg','.jpeg','.webp','.gif','.tif','.tiff','.svg','.psd','.ai']),
  audio:new Set(['.wav','.mp3','.m4a','.aac','.flac','.ogg']),
  project:new Set(['.aep','.prproj','.drp','.blend','.indd','.kra','.xcf']),
  font:new Set(['.ttf','.otf','.woff','.woff2'])
};
const prepared=new Map();
const digest=data=>createHash('sha256').update(data).digest('hex');
async function source(env,relative) {
  if(typeof relative!=='string'||!relative||path.isAbsolute(relative)||relative.length>500) throw Error('Use a workspace-relative video path.');
  const {root,state}=await workspace(env);
  const file=await fs.realpath(path.resolve(root,relative));
  const rel=path.relative(root,file);
  if(!rel||rel.startsWith('..')||path.isAbsolute(rel)||!videoExt.has(path.extname(file).toLowerCase()))
    throw Error('Video must be inside the workspace.');
  if(!(await fs.stat(file)).isFile())throw Error('Video file not found.');
  const dir=path.join(state,'studio');
  await fs.mkdir(dir,{recursive:true});
  const stat=await fs.lstat(dir);
  if(!stat.isDirectory()||stat.isSymbolicLink())throw Error('Unsafe studio directory.');
  return {file,dir};
}
async function assets(env,{query=''}={}) {
  if(typeof query!=='string'||query.length>100)throw Error('Search phrase must be under 100 characters.');
  const {root}=await workspace(env),items=[];let truncated=false;
  async function walk(dir,depth) {
    if(depth>8||items.length>=1000){truncated=true;return;}
    let entries;try{entries=await fs.readdir(dir,{withFileTypes:true});}catch{return;}
    entries.sort((a,b)=>a.name.localeCompare(b.name));
    for(const entry of entries) {
      if(items.length>=1000){truncated=true;break;}
      if(entry.name.startsWith('.')||['node_modules','build','dist','vendor'].includes(entry.name)||entry.isSymbolicLink())continue;
      const full=path.join(dir,entry.name);
      if(entry.isDirectory()){await walk(full,depth+1);continue;}
      if(!entry.isFile())continue;
      const ext=path.extname(entry.name).toLowerCase();
      const category=Object.entries(assetTypes).find(([,extensions])=>extensions.has(ext))?.[0];
      if(!category)continue;
      const relative=path.relative(root,full).split(path.sep).join('/');
      if(query&&!relative.toLowerCase().includes(query.trim().toLowerCase()))continue;
      try {
        const info=await fs.lstat(full);
        if(!info.isFile()||info.isSymbolicLink())continue;
        items.push({path:relative,type:category,bytes:info.size,modified:info.mtime.toISOString()});
      }catch{}
    }
  }
  await walk(root,0);
  return {assets:items,truncated};
}
function fps(value) {
  const [a,b='1']=String(value||'0').split('/').map(Number);
  return b?a/b:0;
}
function literal(value) {return JSON.stringify(String(value)).replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');}
function escapeXml(value) {
  return String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
}
function premiereXml(file,meta,title) {
  const base=Math.round(meta.fps),ntsc=Math.abs(meta.fps-base*1000/1001)<0.015 && Math.abs(meta.fps-base)>0.01;
  const rate='<rate><timebase>'+base+'</timebase><ntsc>'+(ntsc?'TRUE':'FALSE')+'</ntsc></rate>';
  const actual=ntsc?base*1000/1001:base,frames=Math.max(1,Math.round(meta.duration*actual));
  const cuts=[...new Set((meta.cuts||[0]).map(t=>Math.max(0,Math.min(frames-1,Math.round(t*actual)))))].sort((a,b)=>a-b);
  const media='<file id="file-1"><name>'+escapeXml(path.basename(file))+'</name><pathurl>'+escapeXml(pathToFileURL(file).href)+'</pathurl>'+
    rate+'<duration>'+frames+'</duration><media><video><samplecharacteristics>'+rate+
    '<width>'+meta.width+'</width><height>'+meta.height+'</height><anamorphic>FALSE</anamorphic><pixelaspectratio>square</pixelaspectratio></samplecharacteristics></video></media></file>';
  const clips=cuts.map((start,i)=>{
    const end=cuts[i+1]??frames;
    return '<clipitem id="clip-'+(i+1)+'"><name>Shot '+(i+1)+'</name><duration>'+(end-start)+'</duration>'+rate+
      '<start>'+start+'</start><end>'+end+'</end><in>'+start+'</in><out>'+end+'</out>'+
      (i===0?media:'<file id="file-1"/>')+'</clipitem>';
  }).join('');
  return '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE xmeml>\n<xmeml version="5"><sequence id="sequence-1"><name>'+
    escapeXml(title)+'</name><duration>'+frames+'</duration>'+rate+'<media><video><format><samplecharacteristics>'+
    rate+'<width>'+meta.width+'</width><height>'+meta.height+'</height><anamorphic>FALSE</anamorphic><pixelaspectratio>square</pixelaspectratio>'+
    '</samplecharacteristics></format><track>'+clips+'</track></video></media></sequence></xmeml>';
}
function script(file,meta,title) {
  return `// KAIROZ editable composition. Run in After Effects.
(function () {
  if (!app.project) app.newProject();
  app.beginUndoGroup("KAIROZ reference composition");
  try {
    var footage = app.project.importFile(new ImportOptions(new File(${literal(file)})));
    var comp = app.project.items.addComp(${literal(title)}, ${meta.width}, ${meta.height}, 1, ${meta.duration}, ${meta.fps});
    var cuts = ${JSON.stringify(meta.cuts||[0])};
    for (var i = cuts.length - 1; i >= 0; i--) {
      var layer = comp.layers.add(footage);
      layer.name = "Shot " + (i + 1);
      layer.startTime = 0;
      layer.inPoint = cuts[i];
      layer.outPoint = i + 1 < cuts.length ? cuts[i + 1] : ${meta.duration};
    }
    var label = comp.layers.addText(${literal(title)});
    label.name = "KAIROZ editable title";
    label.property("ADBE Transform Group").property("ADBE Position").setValue([${Math.round(meta.width/2)}, ${Math.round(meta.height*0.9)}]);
    comp.openInViewer();
  } finally { app.endUndoGroup(); }
})();
`;
}
function blenderScript(meta,title,blendPath,renderPath) {
  return `import bpy\nimport math\nfrom mathutils import Vector\n\nscene = bpy.context.scene\nbpy.ops.object.select_all(action='SELECT')\nbpy.ops.object.delete(use_global=False)\n\ncurve = bpy.data.curves.new('KAIROZ editable title', type='FONT')\ncurve.body = ${JSON.stringify(title)}\ncurve.align_x = 'CENTER'\ncurve.extrude = 0.04\ncurve.bevel_depth = 0.012\ncurve.bevel_resolution = 3\ntitle = bpy.data.objects.new('KAIROZ editable title', curve)\nscene.collection.objects.link(title)\n\nmaterial = bpy.data.materials.new('KAIROZ cyan')\nmaterial.diffuse_color = (0.05, 0.75, 0.9, 1.0)\nmaterial.use_nodes = True\nshader = material.node_tree.nodes.get('Principled BSDF')\nshader.inputs['Base Color'].default_value = (0.02, 0.48, 0.7, 1.0)\nshader.inputs['Metallic'].default_value = 0.55\nshader.inputs['Roughness'].default_value = 0.24\ntitle.data.materials.append(material)\n\ncamera_data = bpy.data.cameras.new('KAIROZ Camera')\ncamera = bpy.data.objects.new('KAIROZ Camera', camera_data)\nscene.collection.objects.link(camera)\ncamera.location = (0, -7.5, 3.3)\ncamera.rotation_euler = (Vector((0, 0, 0.45)) - camera.location).to_track_quat('-Z', 'Y').to_euler()\ncamera_data.lens = 55\nscene.camera = camera\n\nlight_data = bpy.data.lights.new('KAIROZ Key Light', type='AREA')\nlight = bpy.data.objects.new('KAIROZ Key Light', light_data)\nscene.collection.objects.link(light)\nlight.location = (-3, -4, 5)\nlight_data.energy = 1100\nlight_data.shape = 'DISK'\nlight_data.size = 5\n\nworld = scene.world or bpy.data.worlds.new('KAIROZ World')\nscene.world = world\nworld.color = (0.035, 0.045, 0.08)\nscene.render.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items else 'BLENDER_EEVEE'\nscene.render.resolution_x = 1280\nscene.render.resolution_y = 720\nscene.render.resolution_percentage = 100\nscene.render.image_settings.file_format = 'PNG'\nscene.render.filepath = ${JSON.stringify(renderPath)}\nscene.render.film_transparent = False\nscene.view_settings.view_transform = 'AgX'\nbpy.ops.wm.save_as_mainfile(filepath=${JSON.stringify(blendPath)})\nbpy.ops.render.render(write_still=True)\n`;
}
async function prepare(env,{relative,title},runner=run) {
  if(typeof title!=='string'||!title.trim()||title.length>100)throw Error('Enter a composition title.');
  const {file,dir}=await source(env,relative);
  const probe=env.KAIROZ_FFPROBE||'ffprobe';
  const {stdout}=await runner(probe,['-v','error','-protocol_whitelist','file,pipe','-show_streams','-show_format','-of','json',file],
    {timeout:30000,maxBuffer:2000000,windowsHide:true});
  const data=JSON.parse(stdout),video=data.streams?.find(s=>s.codec_type==='video');
  const meta={width:Number(video?.width),height:Number(video?.height),fps:fps(video?.avg_frame_rate),
    duration:Number(data.format?.duration||video?.duration)};
  if(!Number.isInteger(meta.width)||!Number.isInteger(meta.height)||meta.width<4||meta.height<4||
    meta.width>30000||meta.height>30000||!Number.isFinite(meta.fps)||meta.fps<1||meta.fps>99||
    !Number.isFinite(meta.duration)||meta.duration<=0||meta.duration>10800)throw Error('Unsupported video dimensions, duration or frame rate.');
  const ffmpeg=env.KAIROZ_FFMPEG||'ffmpeg';
  meta.cuts=[0];
  try {
    const detection=await runner(ffmpeg,['-v','info','-nostdin','-protocol_whitelist','file,pipe','-t','120','-i',file,
      '-vf',"select='gt(scene,0.35)',showinfo",'-an','-f','null','-'],
      {timeout:120000,maxBuffer:4000000,windowsHide:true});
    const times=[...(detection.stderr||'').matchAll(/pts_time:([\d.]+)/g)].map(m=>Number(m[1]));
    meta.cuts=[0,...new Set(times.filter(t=>t>0 && t<meta.duration))].sort((a,b)=>a-b).slice(0,100);
  } catch {}
  const id=randomUUID(),jsx=path.join(dir,id+'.jsx'),sheet=path.join(dir,id+'.jpg'),blendScript=path.join(dir,id+'.py');
  const contents=script(file,meta,title.trim());
  const blenderContents=blenderScript(meta,title.trim(),path.join(dir,id+'.blend'),path.join(dir,id+'.png'));
  await fs.writeFile(jsx,contents,{flag:'wx'});
  await fs.writeFile(blendScript,blenderContents,{flag:'wx'});
  await fs.writeFile(path.join(dir,id+'.xml'),premiereXml(file,meta,title.trim()),{flag:'wx'});
  if(prepared.size>=100)prepared.delete(prepared.keys().next().value);
  prepared.set(id,{ae:digest(contents),blender:digest(blenderContents)});
  try {
    const interval=Math.max(1,meta.duration/12);
    await runner(ffmpeg,['-v','error','-nostdin','-protocol_whitelist','file,pipe','-i',file,'-vf',
      'fps=1/'+interval+',scale=320:-1,tile=4x3','-frames:v','1','-n',sheet],
      {timeout:120000,maxBuffer:1000000,windowsHide:true});
    if(!(await fs.stat(sheet)).size)throw Error('No contact sheet');
  } catch {return {id,meta,script:'.kairoz/studio/'+id+'.jsx',blender:'.kairoz/studio/'+id+'.py',timeline:'.kairoz/studio/'+id+'.xml',sheet:null,warning:'Contact sheet unavailable.'};}
  return {id,meta,script:'.kairoz/studio/'+id+'.jsx',blender:'.kairoz/studio/'+id+'.py',timeline:'.kairoz/studio/'+id+'.xml',sheet:'.kairoz/studio/'+id+'.jpg'};
}
async function artifact(env,id,ext) {
  if(!/^[0-9a-f-]{36}$/.test(id)||!['jsx','jpg','xml','srt','json','py','blend','png'].includes(ext))throw Error('Invalid artifact.');
  const {state}=await workspace(env),dir=path.join(state,'studio');
  const stat=await fs.lstat(dir);
  if(!stat.isDirectory()||stat.isSymbolicLink())throw Error('Unsafe studio directory.');
  const file=path.join(dir,id+'.'+ext),info=await fs.lstat(file);
  if(!info.isFile()||info.isSymbolicLink()||info.size>10000000)throw Error('Invalid artifact.');
  return {file,data:await fs.readFile(file)};
}
async function captions(env,{id,relative},runner=run) {
  if(!/^[0-9a-f-]{36}$/.test(id))throw Error('Invalid studio project.');
  if(!env.KAIROZ_WHISPER)throw Error('Local Whisper is not configured.');
  const {file,dir}=await source(env,relative);
  const project=await fs.lstat(path.join(dir,id+'.jsx'));
  if(!project.isFile()||project.isSymbolicLink())throw Error('Invalid studio project.');
  const output=await fs.mkdtemp(path.join(dir,'whisper-'));
  try {
    await runner(env.KAIROZ_WHISPER,[file,'--model','base','--output_format','srt','--output_dir',output],
      {timeout:1200000,maxBuffer:2000000,windowsHide:true});
    const generated=path.join(output,path.parse(file).name+'.srt');
    const contents=await fs.readFile(generated);
    if(!contents.length||contents.length>20000000||!/^\ufeff?\s*1\s*\r?\n/u.test(contents.toString()))
      throw Error('Whisper did not create a valid SRT caption file.');
    const target=path.join(dir,id+'.srt');
    await fs.writeFile(target,contents,{flag:'wx'});
    return {captions:'.kairoz/studio/'+id+'.srt'};
  } finally {await fs.rm(output,{recursive:true,force:true});}
}
async function inspect(env,{id,relative},runner=run) {
  if(!/^[0-9a-f-]{36}$/.test(id))throw Error('Invalid studio project.');
  const {file,dir}=await source(env,relative);
  const project=await fs.lstat(path.join(dir,id+'.jsx'));
  if(!project.isFile()||project.isSymbolicLink())throw Error('Invalid studio project.');
  const ffmpeg=env.KAIROZ_FFMPEG||'ffmpeg';
  const {stderr=''}=await runner(ffmpeg,['-v','info','-nostdin','-protocol_whitelist','file,pipe','-i',file,
    '-vf','blackdetect=d=0.25:pix_th=0.10,freezedetect=n=-50dB:d=2','-an','-f','null','-'],
    {timeout:900000,maxBuffer:4000000,windowsHide:true});
  const black=[];
  for(const match of stderr.matchAll(/black_start:([\d.]+)\s+black_end:([\d.]+)\s+black_duration:([\d.]+)/g))
    black.push({start:Number(match[1]),end:Number(match[2]),duration:Number(match[3])});
  const freezes=[];
  let pending=null;
  for(const line of stderr.split(/\r?\n/)) {
    const start=line.match(/freeze_start:\s*([\d.]+)/),end=line.match(/freeze_end:\s*([\d.]+)\s+freeze_duration:\s*([\d.]+)/);
    if(start)pending=Number(start[1]);
    if(end&&pending!==null){freezes.push({start:pending,end:Number(end[1]),duration:Number(end[2])});pending=null;}
  }
  if(pending!==null)freezes.push({start:pending,end:null,duration:null});
  const report={source:path.basename(file),createdAt:new Date().toISOString(),checks:['black frames >= 0.25 seconds','frozen frames >= 2 seconds'],black,freezes};
  const target=path.join(dir,id+'.json');
  await fs.writeFile(target,JSON.stringify(report,null,2),{flag:'wx'});
  return {report:'.kairoz/studio/'+id+'.json',blackCount:black.length,freezeCount:freezes.length};
}
async function colorAssist(env,{id,relative},runner=run) {
  if(!/^[0-9a-f-]{36}$/.test(id))throw Error('Invalid studio project.');
  const {file,dir}=await source(env,relative);
  const project=await fs.lstat(path.join(dir,id+'.jsx'));
  if(!project.isFile()||project.isSymbolicLink())throw Error('Invalid studio project.');
  const ffmpeg=env.KAIROZ_FFMPEG||'ffmpeg';
  const result=await runner(ffmpeg,['-v','info','-nostdin','-protocol_whitelist','file,pipe','-i',file,
    '-vf','fps=1,signalstats,metadata=print:file=-','-an','-f','null','-'],
    {timeout:900000,maxBuffer:4000000,windowsHide:true});
  const output=(result.stderr||'')+'\n'+(result.stdout||''),samples=[];
  for(const block of output.split(/\n\s*\n/)) {
    const sample={};
    for(const key of ['YAVG','SATAVG','YMIN','YMAX']) {
      const match=block.match(new RegExp('lavfi\\.signalstats\\.'+key+'=([\\d.]+)'));
      if(match)sample[key.toLowerCase()]=Number(match[1]);
    }
    if(Number.isFinite(sample.yavg)&&Number.isFinite(sample.satavg))samples.push(sample);
  }
  if(!samples.length)throw Error('FFmpeg did not return color measurements.');
  const mean=key=>samples.reduce((sum,item)=>sum+item[key],0)/samples.length;
  const luma=mean('yavg'),saturation=mean('satavg'),advice=[];
  if(luma<35)advice.push('Average luminance is low. Review exposure and shadow detail.');
  else if(luma>210)advice.push('Average luminance is high. Review highlight detail.');
  else advice.push('Average luminance is within a broad viewing range. Check scene by scene.');
  if(saturation<25)advice.push('Average saturation is muted. Consider selective color enhancement.');
  else if(saturation>110)advice.push('Average saturation is high. Check vivid colors for clipping.');
  else advice.push('Average saturation is moderate. Check skin tones and individual scenes.');
  return {source:path.basename(file),samples:samples.length,averageLuminance:Number(luma.toFixed(1)),averageSaturation:Number(saturation.toFixed(1)),advice};
}
async function launch(env,id) {
  if(!env.KAIROZ_AFTERFX || path.basename(env.KAIROZ_AFTERFX).toLowerCase()!=='afterfx.exe')throw Error('After Effects is not configured.');
  const {file,data}=await artifact(env,id,'jsx');
  if(!prepared.has(id)||prepared.get(id).ae!==digest(data))throw Error('Generate the script again before running it.');
  const child=spawn(env.KAIROZ_AFTERFX,['-r',file],{shell:false,windowsHide:true,detached:true,stdio:'ignore'});
  await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject);});
  child.unref();
}
async function launchBlender(env,id,runner=run) {
  if(!env.KAIROZ_BLENDER||path.basename(env.KAIROZ_BLENDER).toLowerCase()!==(process.platform==='win32'?'blender.exe':'blender'))
    throw Error('Blender is not configured.');
  const {file,data}=await artifact(env,id,'py');
  if(!prepared.has(id)||prepared.get(id).blender!==digest(data))throw Error('Generate the script again before running it.');
  await runner(env.KAIROZ_BLENDER,['--background','--python',file],{timeout:1200000,maxBuffer:4000000,windowsHide:true});
  const {state}=await workspace(env);
  for(const ext of ['blend','png']) {
    const output=path.join(state,'studio',id+'.'+ext),info=await fs.lstat(output);
    if(!info.isFile()||info.isSymbolicLink()||!info.size)throw Error('Blender did not create the expected '+ext+' output.');
  }
}
module.exports={prepare,artifact,assets,captions,inspect,colorAssist,launch,launchBlender,script,blenderScript,premiereXml};
