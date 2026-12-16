const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const studio=require('../backend/studio.cjs');
const ffmpeg=process.env.KAIROZ_FFMPEG||'ffmpeg';
const ffprobe=process.env.KAIROZ_FFPROBE||'ffprobe';
const available=command=>spawnSync(command,['-version'],{stdio:'ignore'}).status===0;
test('real FFmpeg detects black and frozen spans in a synthetic video',{
  skip:!available(ffmpeg)||!available(ffprobe)
},async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'kairoz-ffmpeg-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const video=path.join(root,'quality.mp4');
  const made=spawnSync(ffmpeg,['-v','error','-y',
    '-f','lavfi','-i','color=c=black:s=320x240:r=24:d=1',
    '-f','lavfi','-i','testsrc2=s=320x240:r=24:d=2',
    '-f','lavfi','-i','color=c=blue:s=320x240:r=24:d=3',
    '-filter_complex','[0:v][1:v][2:v]concat=n=3:v=1:a=0','-pix_fmt','yuv420p',video],
    {encoding:'utf8',timeout:120000,windowsHide:true});
  assert.equal(made.status,0,made.stderr);
  const env={KAIROZ_WORKSPACE:root,KAIROZ_FFMPEG:ffmpeg,KAIROZ_FFPROBE:ffprobe};
  const project=await studio.prepare(env,{relative:'quality.mp4',title:'Quality check'});
  const quality=await studio.inspect(env,{id:project.id,relative:'quality.mp4'});
  assert.ok(quality.blackCount>=1,'expected the black opening to be reported');
  assert.ok(quality.freezeCount>=1,'expected the static blue ending to be reported');
});
