from pathlib import Path
import os,sys,time,io,wave,struct
BASE=Path(os.environ['HALLOW_HOME'])
sys.path.insert(0,str(BASE/'runtime'))
os.environ.update(HF_HUB_OFFLINE="1",TRANSFORMERS_OFFLINE="1",HF_HUB_DISABLE_TELEMETRY="1",HF_HOME=str(BASE/'hf'),TOKENIZERS_PARALLELISM="false",OMP_NUM_THREADS="3")
import torch,numpy as np,mlx.core as mx
from omnivoice.mlx import OmniVoiceMLX
torch.set_num_threads(3)
mx.set_cache_limit(300*1024**2)
model=None
prompts={}
import json
from v2filter import polish
from cadence import duration,normalize,set_tempo
profiles_path=BASE/'voices/profiles.json'
profiles=json.loads(profiles_path.read_text()) if profiles_path.is_file() else []
def voice_prompt(voice,custom):
 if voice in prompts:return prompts[voice]
 if voice!='custom':
  info=profiles[int(voice)]
  root=(BASE/'voices').resolve()
  source=(root/info['file']).resolve()
  if source.parent!=root or source.suffix.lower()!='.wav':raise ValueError('Invalid local sample')
  audio,transcript=str(source),info['text']
 else:
  pcm,transcript=custom
  audio=(np.frombuffer(pcm,dtype='<i2').astype(np.float32)/32768,24000)
 prompt=model.create_voice_clone_prompt(ref_audio=audio,ref_text=transcript,preprocess_prompt=False)
 if voice!='custom':prompts[voice]=prompt
 return prompt
@torch.inference_mode()
def synth(text,speed=1.,seed=2026,steps=24,voice="custom",custom=None,language="id"):
 global model
 if model is None:
  m=OmniVoiceMLX.from_pretrained(str(BASE/'model'),dtype='float16',audio_tokenizer_device='cpu')
  model=m
 prompt=voice_prompt(voice,custom)
 np.random.seed(seed)
 mx.random.seed(seed)
 torch.manual_seed(seed)
 text=normalize(text,language)
 if language not in ('id','en'):raise ValueError('Unsupported language')
 target=duration(text,language)
 # Use a common baseline across parts, including after a paused generation.
 w=model.generate(text=text,language=language,voice_clone_prompt=prompt,duration=target+.36,num_step=steps,guidance_scale=2.,denoise=True,postprocess_output=True)[0].flatten()
 if voice!='custom' and profiles[int(voice)].get('polish'):w=polish(w)
 w=set_tempo(w,target,speed)
 if not np.isfinite(w).all() or np.max(abs(w))<.001: raise ValueError("Invalid audio")
 w=w*(.92/np.max(abs(w)))
 mx.clear_cache()
 buf=io.BytesIO()
 with wave.open(buf,'wb') as a:
  a.setparams((1,2,model.sampling_rate,0,'NONE','NONE'))
  a.writeframes((w*32767).astype('<i2').tobytes())
 meta=b'HallowVoice - AI-generated speech, synthetic voice, not an original recording.\0'
 info=b'INFOICMT'+struct.pack('<I',len(meta))+meta+b'\0'*(len(meta)%2)
 data=buf.getvalue()+b'LIST'+struct.pack('<I',len(info))+info
 return data[:4]+struct.pack('<I',len(data)-8)+data[8:]
