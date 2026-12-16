const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const studio=require('../backend/studio.cjs');
test('studio creates a bounded editable script and contact sheet',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'kairoz-studio-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  await fs.writeFile(path.join(root,'reference.mp4'),'test');
  const runner=async(command,args)=>{
    if(command==='ffprobe')return {stdout:JSON.stringify({streams:[{codec_type:'video',width:1920,height:1080,avg_frame_rate:'24/1'}],format:{duration:'5'}})};
    if(args.some(a=>a.includes('showinfo')))return {stderr:'pts_time:2.5'};
    await fs.writeFile(args.at(-1),'sheet');return {stdout:''};
  };
  const env={KAIROZ_WORKSPACE:root};
  const result=await studio.prepare(env,{relative:'reference.mp4',title:'A "quoted" title'},runner);
  assert.equal(result.meta.fps,24);
  assert.deepEqual(result.meta.cuts,[0,2.5]);
  assert.ok(result.sheet);
  const jsx=await studio.artifact(env,result.id,'jsx');
  assert.match(jsx.data.toString(),/addComp/);
  assert.match(jsx.data.toString(),/\\"quoted\\"/);
  const xml=await studio.artifact(env,result.id,'xml');
  const timeline=xml.data.toString();
  assert.match(timeline,/<!DOCTYPE xmeml>/);
  assert.match(timeline,/<name>A &quot;quoted&quot; title<\/name>/);
  assert.match(timeline,/<clipitem id="clip-1">[\s\S]*?<start>0<\/start><end>60<\/end><in>0<\/in><out>60<\/out>/);
  assert.match(timeline,/<clipitem id="clip-2">[\s\S]*?<start>60<\/start><end>120<\/end><in>60<\/in><out>120<\/out>/);
  assert.match(timeline,/file:\/\/\/.*reference\.mp4/);
  const captions=await studio.captions({...env,KAIROZ_WHISPER:'whisper'},{id:result.id,relative:'reference.mp4'},async(command,args)=>{
    assert.equal(command,'whisper');
    assert.deepEqual(args.slice(1,6),['--model','base','--output_format','srt','--output_dir']);
    await fs.writeFile(path.join(args.at(-1),'reference.srt'),'1\n00:00:00,000 --> 00:00:01,000\nHello\n');
    return {stdout:''};
  });
  assert.equal(captions.captions,'.kairoz/studio/'+result.id+'.srt');
  assert.match((await studio.artifact(env,result.id,'srt')).data.toString(),/Hello/);
  await assert.rejects(studio.captions(env,{id:result.id,relative:'reference.mp4'}),/not configured/);
  const quality=await studio.inspect(env,{id:result.id,relative:'reference.mp4'},async(command,args)=>{
    assert.equal(command,'ffmpeg');
    assert.ok(args.at(-5).includes('blackdetect'));
    return {stderr:'[blackdetect] black_start:1 black_end:1.5 black_duration:0.5\n[freezedetect] freeze_start:2.0\n[freezedetect] freeze_end:4.0 freeze_duration:2.0\n'};
  });
  assert.equal(quality.blackCount,1);assert.equal(quality.freezeCount,1);
  const report=JSON.parse((await studio.artifact(env,result.id,'json')).data.toString());
  assert.equal(report.black[0].duration,.5);assert.equal(report.freezes[0].duration,2);
  await assert.rejects(studio.prepare(env,{relative:'../outside.mp4',title:'Test'},runner));
  await assert.rejects(studio.artifact(env,'../../x','jsx'));
});
