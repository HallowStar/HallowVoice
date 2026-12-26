const box=$('words'),player=$('audio'),btn=$('say'),info=$('speechState'),speaker=$('speaker'),meter=$('meter');
for(const [id,profile] of voices)speaker.add(new Option(profile.name+' · AI',id));
const canCompare=data.length===3&&local.phrases.length===2;
for(const id of ['compare','practice','interview'])$(id).hidden=!canCompare;
const firstExample=box.value;
function showVoices(){
 const empty=voices.size===0;
 speaker.hidden=empty;
 speaker.closest('label').hidden=empty;
 $('insert').hidden=empty;
 $('example').hidden=voices.size<2;
}
showVoices();
let pending=false,url='',lastKey='',auto=false,job=null,pausing=false;
const language=$('language');
const keyNow=()=>JSON.stringify([box.value.trim(),$('pace').value,speaker.value,language.value]);
const currentPlan=()=>plan(box.value,speaker.value,language.value,+$('pace').value);
const message=(str,error=false)=>{info.textContent=str;info.classList.toggle('error',error)};
function update(){
 const n=box.value.length;
 let parts=[],error='';
 try{parts=currentPlan()}catch(e){error=e.message}
 $('count').textContent=n.toLocaleString('en-US')+' / 50,000 characters · '+parts.length+' part'+(parts.length===1?'':'s');
 for(const el of [language,$('insertPause'),$('bilingual'),speaker,$('pace'),$('insert'),$('clear'),$('example'),$('interview'),$('addVoice')])el.disabled=pending;
 box.readOnly=pending;
 $('clear').disabled=pending||!n;
 btn.disabled=pending||!!error||!parts.length||!speaker.value;
 const resume=job&&job.key===keyNow();
 btn.innerHTML=pending?'Generating…':playIcon+(resume?'Resume':lastKey===keyNow()?'New take':'Generate & play');
 $('pauseJob').hidden=!pending||parts.length<2;
 $('pauseJob').textContent=pausing?'Keep going':'Pause after part';
 meter.hidden=!(resume||pending);
 if(!pending){
  if(!voices.size)message('Choose + Add voice to start with an authorized sample.');else if(error)message(error,true);
  else if(resume)message('Paused · '+job.clips.length+' of '+job.parts.length+' parts ready. Resume in this window.');
  else if(lastKey&&lastKey!==keyNow())message('The player has your previous take. Generate to hear the changes.');
  else {
   const languages=[...new Set(parts.map(p=>p.language==='en'?'English':'Indonesian'))];
   message((languages.length?languages.join(' + ')+' · ':'')+'AI speech generated on this Mac');
  }
 }
}
function reset(){player.pause();auto=false;update()}
function mode(id){
 stop();queue=false;ui();player.pause();auto=false;
 $('typing').hidden=id!=='type';$('listen').hidden=id==='type';
 if(id!=='type'){practice=id==='practice';refresh()}
 for(const n of ['type','compare','practice'])$(n).setAttribute('aria-pressed',String(id===n));
}
for(const n of ['type','practice','compare'])$(n).onclick=()=>mode(n);
box.oninput=reset;
$('pace').onchange=speaker.onchange=language.onchange=reset;
$('insertPause').onclick=()=>{
 const pos=box.selectionEnd;
 box.setRangeText(' [pause 0.5] ',pos,pos,'end');
 reset();box.focus();
};
$('bilingual').onclick=()=>{
 if(box.value&&box.value!==firstExample&&!confirm('Replace your script with the bilingual example?'))return;
 language.value='auto';
 box.value='Aku udah sampai kampus, tapi kelasnya belum mulai. [pause 0.6] I thought the class was online, so I went back home.';
 reset();box.focus()
};
$('example').onclick=()=>{
 if(box.value&&box.value!==firstExample&&!confirm('Replace your script with the example?'))return;
 const [a,b]=Array.from(voices.values(),p=>p.name);
 box.value='['+a+'] Besok kita ketemu jam berapa?\n['+b+'] How about ten in the morning?\n['+a+'] Oke, sampai besok!';
 reset();box.focus()
};
$('clear').onclick=()=>{if(box.value.length>200&&!confirm('Clear the entire script?'))return;box.value='';reset();box.focus()};
$('insert').onclick=()=>{
 const pos=box.value.slice(0,box.selectionStart).lastIndexOf('\n')+1;
 const oldTag=box.value.slice(pos).match(/^[ \t]*\[[^\]\n]+\][ \t]*/);
 box.setRangeText('['+voices.get(speaker.value).name+'] ',pos,pos+(oldTag?.[0].length||0),'end');
 reset();box.focus()
};
box.onkeydown=e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();btn.click()}};
$('pauseJob').onclick=()=>{pausing=!pausing;update()};
async function render(part,pace,seed){
 const {voice,pcm,transcript}=voices.get(part.speaker);
 const response=await native({action:'render',text:part.text,language:part.language,pace,seed,voice,pcm:pcm||'',transcript:transcript||''});
 const bytes=Uint8Array.from(atob(response),c=>c.charCodeAt(0));
 return prepare(bytes.buffer,part.gap,part.after);

}
btn.onclick=async()=>{
 if(btn.disabled||pending)return;
 const k=keyNow(),pace=+$('pace').value;
 if(!job||job.key!==k)job={key:k,parts:currentPlan(),clips:[],seed:k===lastKey?Math.floor(Math.random()*2000000000)+1:52};
 const {parts,clips}=job;
 pending=true;pausing=false;auto=true;player.pause();
 meter.max=parts.length;meter.value=clips.length;update();
 const start=Date.now(),from=clips.length;
 const status=()=>{
  const p=parts[clips.length];if(!p)return;
  const done=clips.length-from,seconds=Math.floor((Date.now()-start)/1000);
  const eta=done?' · About '+Math.max(1,Math.round(seconds/done*(parts.length-clips.length)/60))+' min left':'';
  message('Part '+(clips.length+1)+' of '+parts.length+' · '+voices.get(p.speaker).name+' · '+p.language.toUpperCase()+' · '+pace+'× · '+seconds+' s'+(parts.length>3?eta:''));
 };
 status();const timer=setInterval(status,1000);
 let failure='';
 try{
  while(clips.length<parts.length){
   status();
   const clip=await render(parts[clips.length],pace,job.seed);
   clips.push(clip);meter.value=clips.length;
   if(pausing&&clips.length<parts.length)return;
  }
  const blob=joinWav(clips),next=URL.createObjectURL(blob);
  if(url)URL.revokeObjectURL(url);
  lastBlob=blob;url=next;lastKey=k;job=null;
  $('download').href=player.src=url;
  $('download').download='HallowVoice-AI-'+(parts.every(p=>p.speaker===parts[0].speaker)&&standardVoices.has(parts[0].speaker)?'Speech-':'')+Date.now()+'.wav';
  $('result').hidden=false;
  $('takeTitle').textContent='AI take · '+parts.length+' part'+(parts.length===1?'':'s')+' · '+(blob.size/1000000).toFixed(1)+' MB';
  $('lastText').textContent=box.value;
  if(auto&&!$('typing').hidden)player.play().catch(()=>{if(auto&&!pending&&keyNow()===k)message('AI take ready. Press play to listen.')});
 }catch(e){
  failure='Part '+(clips.length+1)+' · '+(e.message||'Generation failed. Try resuming.');
 }finally{
  clearInterval(timer);pending=false;update();
  if(failure)message(failure,true);
  else if(!job)message('One WAV ready · '+pace+'× · Generated locally');
 }
};
$('addVoice').onclick=()=>{$('charError').textContent='';$('voiceDialog').showModal()};
$('closeDialog').onclick=()=>$('voiceDialog').close();
$('voiceForm').onsubmit=async e=>{
 e.preventDefault();
 const name=$('charName').value.trim(),id=speakerId(name),file=$('sample').files[0],transcript=$('transcript').value.trim();
 const dialog=$('voiceDialog');
 $('saveVoice').disabled=true;
 try{
  if(/^(en|id|auto|pause(?: .*?)?)$/i.test(id)||!hasSpeech(name)||/[\[\]]/.test(name)||voices.has(id))throw Error('Choose a unique name without brackets.');
  if(transcript.length<2||!hasSpeech(transcript))throw Error('Enter the spoken words.');
  if(!file||file.size>12000000)throw Error('Select a short audio file up to 12 MB.');
  const decoder=new OfflineAudioContext(1,rate,rate);
  const audio=await decoder.decodeAudioData(await file.arrayBuffer());
  if(audio.duration<3||audio.duration>15)throw Error('Choose a clip between 3 and 15 seconds.');
  const mono=new Float32Array(audio.length);
  for(let c=0;c<audio.numberOfChannels;c++){
   const channel=audio.getChannelData(c);
   for(let j=0;j<mono.length;j++)mono[j]+=channel[j]/audio.numberOfChannels;
  }
  let peak=0;
  for(const a of mono)peak=Math.max(peak,Math.abs(a));
  if(peak<.012)throw Error('Choose a clearer recording with audible speech.');
  const samples=Int16Array.from(mono,x=>Math.round(30000*x/peak));
  const bytes=new Uint8Array(samples.buffer);
  let raw='';
  for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
  if(!dialog.open)return;
  voices.set(id,{voice:'custom',name,transcript,pcm:btoa(raw)});
  speaker.add(new Option(name+' · AI',id));speaker.value=id;
  showVoices();dialog.close();$('voiceForm').reset();reset();
  message(name+' added to this window. Use ['+name+'] for dialogue.');
 }catch(e){$('charError').textContent=e instanceof DOMException?'Cannot read this clip. Try a WAV file.':e.message}
 finally{$('saveVoice').disabled=false}
};
$('interview').onclick=()=>{
 if(box.value&&box.value!==firstExample&&!confirm('Replace your script with the interview line?'))return;
 box.value=local.phrases[0].join(' ');
 reset();box.focus()
};
window.addEventListener('beforeunload',e=>{
 if(pending||job?.clips.length){e.preventDefault();e.returnValue=''}
});
update();mode('type');
