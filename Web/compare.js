const $=id=>document.getElementById(id);
const icon='<svg viewBox="0 0 24 24"><path d="M12 3v12m-5-5 5 5 5-5M4 15v4q0 2 2 2h12q2 0 2-2v-4"/></svg>';
const rows=[0,1].map((n)=>{
 const el=document.createElement('section');el.className='track';
 el.innerHTML='<div class="tracktop"><button class="rowname"><span class="tag">'+(n?'B':'A')+'</span><span class="name"></span><span class="state"></span></button><div class="group"><span class="nums"></span><a class="download">'+icon+'</a></div></div><div class="wave"><canvas aria-hidden="true"></canvas><input type="range" min="0" step=".005" value="0"></div>';
 $('tracks').append(el);return el;
});
const playIcon='<svg viewBox="0 0 20 20"><path d="M5 3v14l11-7z" fill="currentColor"/></svg>', pauseIcon='<svg viewBox="0 0 20 20"><path d="M6 4v12m8-12v12" stroke-width="4"/></svg>';
let practice=false,extra=null,current=0,ids=[0,1],position=0,running=false,loop=false,queue=false,ctx,source,started=0,startAt=0,revision=0;
const duration=()=>Math.max(.01,...ids.map(i=>data[i]?.duration||0)),active=()=>data[ids[current]],key=()=>current?'B':'A';
function draw(){
 rows.forEach((r,n)=>{
  if(r.hidden||!data[ids[n]])return;
  const canvas=r.querySelector('canvas'),g=canvas.getContext('2d'),w=canvas.clientWidth,h=canvas.clientHeight,dpr=window.devicePixelRatio||1;
  if(!w)return;
  canvas.width=w*dpr;canvas.height=h*dpr;g.scale(dpr,dpr);
  const t=data[ids[n]],len=w*t.duration/duration(),num=Math.max(30,Math.floor(len/3.3));
  g.fillStyle=n?'#b24c22':'#00776a';g.globalAlpha=n===current?1:.67;
  for(let j=0;j<num;j++){
   const a=Math.floor(j*t.bars.length/num),b=Math.max(a+1,Math.floor((j+1)*t.bars.length/num));
   const H=Math.max(2,Math.max(...t.bars.slice(a,b))*(h-10));
   g.fillRect(j*len/num,(h-H)/2,2.15,H);
  }
  g.globalAlpha=1;g.fillStyle='#817c702e';for(let p=1;p<duration();p++)g.fillRect(p*w/duration(),0,1,h);
 });
}
function sync(){
 const d=duration(),p=Math.min(position,d);
 $('clock').textContent=p.toFixed(2)+' / '+d.toFixed(2)+' s';
 for(const r of rows){r.style.setProperty('--pos',(100*p/d)+'%');r.querySelector('input').value=p}
 $('first').classList.toggle('live',running&&p<active().duration*.45);
 $('last').classList.toggle('live',running&&p>active().duration*.58);
}
function ui(){
 $('play').innerHTML=(running?pauseIcon:playIcon)+(running?'Pause':'Play '+key());
 $('both').hidden=ids.length===1;
 $('both').setAttribute('aria-pressed',String(queue));
 $('repeat').setAttribute('aria-pressed',String(loop));
 document.body.style.setProperty('--accent',current?'var(--b)':'var(--a)');
 rows.forEach((r,n)=>{
  r.classList.toggle('active',n===current);r.querySelector('button').setAttribute('aria-pressed',String(n===current));
  r.querySelector('.state').textContent=n===current?(running?'Playing':'Selected'):'';
 });
 draw();sync()
}
function snapshot(){if(running)position=Math.min(duration(),startAt+(ctx.currentTime-started)*Number($('speed').value))}
function stop(){
 revision++;snapshot();running=false;
 if(source){source.onended=null;try{source.stop()}catch{}source.disconnect();source=null}
}
function tick(rev){
 if(rev!==revision||!running)return;
 snapshot();sync();requestAnimationFrame(()=>tick(rev))
}
function context(){if(!ctx)ctx=new AudioContext();return ctx}
async function play(){
 const rev=++revision, t=active();
 try{
  const ac=context();await ac.resume();
  if(!t.buf){const bytes=Uint8Array.from(atob(t.src.split(',')[1]),c=>c.charCodeAt(0));t.buf=await ac.decodeAudioData(bytes.buffer)}
  if(rev!==revision)return;
  if(position>=t.duration-.01)position=0;
  source=ac.createBufferSource();source.buffer=t.buf;source.playbackRate.value=Number($('speed').value);
  source.connect(ac.destination);startAt=position;started=ac.currentTime;running=true;
  source.onended=()=>{
   if(rev!==revision)return;
   source.disconnect();source=null;running=false;position=0;
   if(queue&&current===0){current=1;ui();play();return}
   if(loop){if(queue)current=0;ui();play();return}
   queue=false;ui()
  };
  source.start(0,position);ui();tick(rev)
 }catch(e){stop();ui();$('notice').textContent='Playback failed. Try saving the WAV instead.'}
}
function toggle(){if(running){stop();ui()}else play()}
function pick(n,p,force=false){
 if(n>=ids.length)return;
 const live=running;stop();queue=false;current=n;
 if(p!==undefined)position=p;
 if(position>=active().duration)position=0;
 ui();if(live||force)play();
}
function refresh(){
 stop();queue=false;position=0;current=0;
 ids=practice?(extra?[2,3]:[2]):[0,1];
 $('title').textContent=practice?'A new sentence':'Voice comparison';
 $('intro').textContent=practice?'Listen to a new sentence or add your own recording.':'Compare the recording with the same sentence in the AI voice.';
 const line=local.phrases[practice?1:0];
 $('first').textContent=line[0];$('last').textContent=line[1];
 $('compare').setAttribute('aria-pressed',String(!practice));$('practice').setAttribute('aria-pressed',String(practice));
 $('hints').hidden=practice;$('upload').hidden=!practice;$('remove').hidden=!practice||!extra;
 $('upload').firstChild.textContent=extra?'Replace recording':'Add a recording for comparison';
 $('sub').textContent=practice?'Try your own reading':'What to listen for';
 $('note').textContent=practice?'Add your own take to switch between the readings. Your recording stays on this Mac.':'Listen to the pace of each phrase and how the last word ends.';
 $('notice').textContent='';
 rows.forEach((r,n)=>{
  r.hidden=n>=ids.length;if(r.hidden||!data[ids[n]])return;
  const index=ids[n],t=data[index],name=['Recording','AI reading','AI sample','Your recording'][index];
  r.querySelector('.name').textContent=name;
  r.querySelector('.nums').textContent=t.duration.toFixed(2)+' seconds';
  const a=r.querySelector('a');a.hidden=index===3;a.href=t.src||'';a.download=name.replaceAll(' · ','-')+'.wav';a.title='Download '+name+' WAV';a.setAttribute('aria-label',a.title);
  const input=r.querySelector('input');input.max=duration();input.setAttribute('aria-label','Seek '+name);
 });
 $('ruler').innerHTML=Array.from({length:5},(_,i)=>'<span>'+Number((duration()*i/4).toFixed(2))+'s</span>').join('');ui()
}
rows.forEach((r,n)=>{
 r.querySelector('button').onclick=()=>pick(n);
 r.querySelector('input').oninput=e=>pick(n,Number(e.target.value));
});
$('play').onclick=toggle;
$('both').onclick=()=>{stop();current=0;position=0;queue=true;ui();play()};
$('repeat').onclick=()=>{loop=!loop;ui()};
$('speed').onchange=()=>{if(source&&running){startAt=position;started=ctx.currentTime;source.playbackRate.value=Number($('speed').value)}};
$('practice').onclick=()=>{practice=true;refresh()};
$('compare').onclick=()=>{practice=false;refresh()};
$('newFile').onchange=async e=>{
 const f=e.target.files[0];if(!f)return;stop();ui();e.target.value='';
 try{if(f.size>30000000)throw Error();const buf=await context().decodeAudioData(await f.arrayBuffer());if(buf.duration>60||buf.duration<.1)throw Error();
 const ch=buf.getChannelData(0),bars=[];
 for(let j=0;j<460;j++){let sum=0;const l=Math.floor(j*ch.length/460),end=Math.floor((j+1)*ch.length/460);for(let k=l;k<end;k++)sum+=ch[k]*ch[k];bars.push(Math.sqrt(sum/Math.max(1,end-l)))}
 const peak=Math.max(.0001,...bars);extra=data[3]={buf,duration:buf.duration,bars:bars.map(n=>(n/peak)**.68)};refresh()
 }catch{$('notice').textContent='Choose a playable recording up to 60 seconds and 30 MB. WAV and MP3 work well.'}
};
$('remove').onclick=()=>{extra=null;data.length=3;refresh()};
window.addEventListener('keydown',e=>{if(!$('typing').hidden||e.altKey||e.ctrlKey||e.metaKey||e.repeat||e.target.matches('select,input'))return;
 if(e.key===' '&&!e.target.matches('button,a')){e.preventDefault();toggle()}
 if(e.key.toLowerCase()==='a')pick(0);
 if(e.key.toLowerCase()==='b')pick(1);
});
window.addEventListener('resize',draw);
