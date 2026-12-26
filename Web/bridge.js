const native=body=>window.webkit.messageHandlers.voice.postMessage(body);
const data=local.comparison;
let lastBlob=null, saving=false;
async function saveWav(blob,name){
 if(!blob||saving)return;
 saving=true;
 try{
  if(!await native({action:'begin',name}))return;
  // Bound the size of individual messages even for a long script.
  for(let pos=0;pos<blob.size;pos+=393216){
   const bytes=new Uint8Array(await blob.slice(pos,pos+393216).arrayBuffer());
   let raw='';
   for(let k=0;k<bytes.length;k+=8192)raw+=String.fromCharCode(...bytes.subarray(k,k+8192));
   await native({action:'append',chunk:btoa(raw)});
  }
  await native({action:'finish'});
  if(!pending)message('WAV saved on this Mac');
 }catch(e){
  await native({action:'cancel'}).catch(()=>{});
  alert('Could not save the WAV. Please try another location.');
 }finally{saving=false}
}
document.addEventListener('click',e=>{
 const link=e.target.closest('a[download]');
 if(!link)return;
 e.preventDefault();
 if(link.id==='download')return saveWav(lastBlob,link.download);
 const a=link.href.split(',')[1];
 if(a)saveWav(new Blob([Uint8Array.from(atob(a),c=>c.charCodeAt(0))]),link.download)
});
window.addEventListener('keydown',e=>{
 if(e.metaKey&&e.key.toLowerCase()==='s'){
  e.preventDefault();if(lastBlob)saveWav(lastBlob,document.getElementById('download').download)
 }
});
