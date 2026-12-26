const limit=50000, rate=24000, hasSpeech=s=>/[\p{L}\p{N}]/u.test(s);
function speakerId(label){
 return label.trim().toLowerCase().replace(/\s+/g,' ');
}
const standardVoices=new Map(local.names.map((name,i)=>[speakerId(name),{voice:String(i),name}]));
const voices=new Map(standardVoices);
const terms=s=>new Set(s.split(' '));
const enTerms=terms("i i'm i've i'd i'll am you you're my me your our their it's she he him her his they we how who the was what why where when didn't don't can can't won't going is are please for thank thanks good morning everyone actually with so that this then today wait english review seriously really coffee hello life love story okay hi guys let's right first class went yes no better think see just knew know work meeting library weather");
const idTerms=terms("aku saya dia gue gua lo kamu lu ini itu ada yang jadi juga dari mana sama ke gak ga nggak kok udah aja sudah ya sih deh banget tuh tadi tapi lagi bisa terus tiba apa mau gini cerita dan karena kalau emang kayak saya kita baru rumah di aja iya buat kan paling makasih selamat pagi bagaimana kenapa kirain pas makan eh belum sampai nanti kelas kelasnya jadinya kampus kuliah halo semuanya selalu apa pagi ngobrol beneran tolong jangan sekarang hari senang datang pulang kamu masih bahasa besok setelah ketika dengan harus aja rasanya ingin teman temen ya keren");
function detectLanguage(text,previous){
 let score=0,english=0,indo=0;
 for(const w of text.toLowerCase().replaceAll('’',"'").match(/[a-z]+(?:'[a-z]+)?/g)||[]){
  if(['online','offline','makeup','wifi','laptop','phone','video'].includes(w))continue;
  if(idTerms.has(w)){indo++;continue}
  if(enTerms.has(w)){english++;continue}
  const t=' '+w+' ';let sum=0;
  for(let i=0;i<t.length-1;i++)sum+=(languageOdds[t.slice(i,i+2)]||0)*.4+(i+2<t.length?languageOdds[t.slice(i,i+3)]||0:0);
  score+=Math.max(-1.5,Math.min(1.5,sum/4));
 }
 if(indo||english)score+=(english-indo)*3;
 if(!english&&indo)return 'id';
 if(!indo&&english)return 'en';
 return Math.abs(score)<.18?(previous||'id'):score>0?'en':'id';
}
function sentences(text){
 // Keep titles, decimals, initials and web addresses intact.
 const out=[];let start=0;
 for(const m of text.matchAll(/(?:\.{3,}|[…!?]+|\.)(?:["”’')\]]*)(?=\s|$)/gu)){
  const stop=m.index+m[0].length;
  const section=text.slice(start,stop).trim();
  if(m[0]==='.'&&stop<text.length&&/(?:\b(?:Mr|Dr|Ms|Mrs|Prof|No|Jl|Lt|St|Rd|Capt|Jr|Sr|vs|etc)|\b[A-Z]|\b(?:[a-zA-Z]\.)+[a-zA-Z])\.$/i.test(section))continue;
  if(hasSpeech(section))out.push(section);
  start=stop;
 }
 if(hasSpeech(text.slice(start)))out.push(text.slice(start).trim());
 return out;
}
function sections(line){
 const result=[];
 while(line.length>152){
  const slice=line.slice(0,153);
  const last=(re,min)=>Array.from(slice.matchAll(re)).filter(m=>m.index>=min).at(-1)?.index;
  let at=last(/(?<=[,;:—])\s/gu,54)??last(/\s(?=(and|but|because|while|so|dan|tapi|karena|terus|jadi)\b)/giu,82)??last(/\s/g,1)??152;
  if(/[\uD800-\uDBFF]/.test(line[at-1]))at--;
  result.push(line.slice(0,at).trim());
  line=line.slice(at).trimStart();
 }
 result.push(line);
 return result.filter(hasSpeech);
}
function plan(script,selected,language='auto',speed=1){
 if(script.length>limit)throw Error('This script is over 50,000 characters. Split it into two projects.');
 const parts=[];
 let speaker=selected,blank=false,explicit=null,mode=language,newLine=false;
 for(let line of script.split(/\r?\n/)){
  line=line.trim().replace(/\s+/g,' ');
  if(!line){blank=true;continue}
  mode=language;
  newLine=true;
  for(const span of line.split(/(\[[^\]\n]+\])/g)){
   const tag=span.match(/^\[([^\]]+)\]$/);
   if(tag){
    const label=tag[1].toLowerCase().trim();
    if(['en','id','auto'].includes(label)){mode=label;continue}
    const m=label.match(/^pause(?:\s+(\d+(?:\.\d+)?|\.\d+)\s*(ms|s)?)?$/);
    if(m){
     const seconds=m[1]?Number(m[1])/(m[2]==='ms'?1000:1):.5;
     if(seconds<.1||seconds>10)throw Error('Use a pause from 0.1 to 10 seconds.');
     explicit=seconds;continue
    }
    if(/^pause\b/.test(label))throw Error('Use [pause 0.5] for half a second.');
    speaker=speakerId(label);
    if(!voices.has(speaker))throw Error('Unknown voice ['+tag[1]+']. Add the character or change the name.');
    continue
   }
   for(const phrase of sentences(span.trim())){
    const lang=mode==='auto'?detectLanguage(phrase,parts.at(-1)?.language):mode;
    for(const text of sections(phrase)){
     const prev=parts.at(-1);
     const end=(prev?.text||'').replace(/["”’')\]]+$/u,'');
     const gap=!prev?0:blank?.65:prev.speaker!==speaker?.38:/(?:…|\.{3,})$/.test(end)?.52:/[!?]$/.test(end)?.36:/\.$/.test(end)?.31:/[,;:]$/.test(end)?.18:newLine?.26:.1;
     parts.push({speaker,text,language:lang,gap:explicit??(gap/speed)});
     explicit=null;newLine=false;blank=false;
    }
   }
  }
 }
 if(explicit!==null&&parts.length)parts.at(-1).after=explicit;
 return parts;
}
// Each response from the local engine is a mono 24 kHz PCM WAV with a trailing INFO tag.
function prepare(bytes,gap,after=0){
 const v=new DataView(bytes);
 if(v.getUint32(0)!==0x52494646||v.getUint16(20,true)!==1||v.getUint16(22,true)!==1||
    v.getUint32(24,true)!==rate||v.getUint16(34,true)!==16||v.getUint32(36)!==0x64617461)
  throw Error('Unexpected audio format. Restart HallowVoice and try again.');
 const pcm=new Int16Array(bytes,44,v.getUint32(40,true)/2);
 let first=0,end=pcm.length,energy=0,count=0,peak=0;
 while(first<end&&Math.abs(pcm[first])<390)first++;
 while(end>first&&Math.abs(pcm[end-1])<390)end--;
 if(end-first<rate*.08)throw Error('A section sounded empty. Retry to generate it again.');
 for(let i=first;i<end;i++){
  const a=Math.abs(pcm[i]);peak=Math.max(a,peak);
  if(a>390){energy+=a*a;count++}
 }
 const gain=Math.min(30600/peak,Math.max(.54,Math.min(1.55,4700/Math.sqrt(energy/count))));
 const lead=Math.min(first,Math.floor(rate*(gap?Math.min(.06,gap/2):.085)));
 const tail=Math.min(pcm.length-end,Math.round(rate*.075));
 const audio=pcm.slice(first-lead,end+tail);
 const ramp=120;
 for(let i=0;i<audio.length;i++)audio[i]=Math.round(audio[i]*gain*Math.min(1,i/ramp,(audio.length-1-i)/ramp));
 return {audio,lead,tail,gap,after};
}
function joinWav(clips){
 const pieces=[],encode=s=>new TextEncoder().encode(s);
 let size=0,tail=0;
 for(const c of clips){
  const wanted=Math.round(c.gap*rate);
  // Compensate for the preserved audio edges, even for a very short join.
  let excess=Math.max(0,tail+c.lead-wanted);
  if(excess&&pieces.length){
   const prior=pieces.at(-1),cut=Math.min(excess,tail);
   pieces[pieces.length-1]=prior.subarray(0,prior.length-cut);size-=cut*2;excess-=cut;
  }else if(!pieces.length&&!wanted)excess=0;
  const pause=new Int16Array(Math.max(0,wanted-c.lead-tail));
  const sound=c.audio.subarray(excess);
  pieces.push(pause,sound);
  tail=c.tail;size+=pause.byteLength+sound.byteLength;
 }
 const ending=clips.at(-1)?.after;
 if(ending){const pad=new Int16Array(Math.max(0,Math.round(ending*rate)-tail));pieces.push(pad);size+=pad.byteLength}
 const tag=encode('HallowVoice - AI-generated speech. Synthetic voices.\0');
 const meta=new Uint8Array(20+tag.length+(tag.length%2)), info=new DataView(meta.buffer);
 meta.set(encode('LIST'));info.setUint32(4,meta.length-8,true);meta.set(encode('INFOICMT'),8);info.setUint32(16,tag.length,true);meta.set(tag,20);
 const head=new Uint8Array(44),h=new DataView(head.buffer);
 head.set(encode('RIFF'));h.setUint32(4,36+size+meta.length,true);
 head.set(encode('WAVEfmt '),8);h.setUint32(16,16,true);
 h.setUint16(20,1,true);h.setUint16(22,1,true);h.setUint32(24,rate,true);
 h.setUint32(28,rate*2,true);h.setUint16(32,2,true);h.setUint16(34,16,true);
 head.set(encode('data'),36);h.setUint32(40,size,true);
 return new Blob([head,...pieces,meta],{type:'audio/wav'});
}
