"""Estimate phrase duration and apply the selected pace without regenerating the voice."""
import os,re,json,subprocess,shutil
from pathlib import Path
from functools import lru_cache
import numpy as np
from num2words import num2words
RATE=24000
ROOT=Path(os.environ['HALLOW_HOME'])

def normalize(text,language):
 text=text.replace('’',"'").replace('“','"').replace('”','"')
 if language=='en':
  text=re.sub(r'\b(Mr|Dr|Ms|Mrs|Prof)\.(?=\s)',lambda m: {'Mr':'Mister','Dr':'Doctor','Ms':'Ms','Mrs':'Mrs','Prof':'Professor'}[m[1]],text)
  text=re.sub(r'\b(\d{1,2}):(\d\d)\b',lambda m:num2words(int(m[1]))+' '+('o’clock' if m[2]=='00' else ('oh ' if m[2][0]=='0' else '')+num2words(int(m[2]))),text)
  text=re.sub(r'\b(\d{1,4})(st|nd|rd|th)\b',lambda m:num2words(int(m[1]),to='ordinal'),text,flags=re.I)
  text=re.sub(r'\b(\d{1,6})(?:\.(\d{1,4}))?%?',lambda m:num2words(int(m[1]))+(' point '+' '.join(num2words(int(n)) for n in m[2]) if m[2] else '')+(' percent' if m[0].endswith('%') else ''),text)
  text=re.sub(r'\b(AI|USB|USA|UK|ATM|CEO|UI|API|PDF|GPS|TV|IT|ID|FBI|FAQ|AM|PM)\b',lambda m:' '.join(m[0]),text)
 return text.strip()

@lru_cache(1)
def dictionary():
 import cmudict
 return cmudict.dict()

def words(text):return re.findall(r"[^\W_]+(?:'[^\W_]+)*",text.lower(),re.U)
def id_features(text):
 tokens=words(text)
 syl=sum(max(1,len(re.findall('[aeiou]',w))) if not w.isdigit() else 3*len(w) for w in tokens)
 return np.array([syl,len(tokens),1.],float)

@lru_cache(1)
def weights():
 p=ROOT/'voices/timing.json'
 return np.asarray(json.loads(p.read_text())['coef'] if p.exists() else [.104,.062,.075])
def duration(text,language):
 tokens=words(text)
 if language=='en':
  phones=syllables=0
  for word in tokens:
   found=dictionary().get(word)
   if found:
    phones+=len(found[0])
    syllables+=max(1,sum(p[-1].isdigit() for p in found[0]))
   else:
    phones+=max(2,len(word)*.84)
    syllables+=max(1,len(re.findall('[aeiouy]+',word)))
  seconds=.046*phones+.095*syllables+.066*len(tokens)+.08
 else:
  # Allow time for conversational phrasing.
  seconds=float(id_features(text)@weights())*1.16
 return max(.64,min(16.,seconds+.13*len(re.findall('[,:;—]',text))))

def boundaries(w):
 # Find sustained energy, allowing room for quiet first/last consonants.
 width=240
 values=np.pad(w,(0,(-len(w))%width)).reshape(-1,width)
 level=np.sqrt(np.mean(values**2,axis=1))
 hits=np.flatnonzero(level>max(1e-6,np.max(level)*.058))
 if not len(hits):return 0,len(w)
 return max(0,int(hits[0])*width-1200),min(len(w),(int(hits[-1])+1)*width+1440)

def clean_phrase(x):
 # Find sustained voicing. A generated breath before the first word can
 # be louder than a consonant, so don't use peak level alone.
 n=len(x)//240
 if n<20:return x
 block=x[:n*240].reshape(n,240)
 rms=np.sqrt(np.mean(block**2,axis=1))
 voiced=[]
 for i in range(n-3):
  if rms[i]<rms.max()*.072:continue
  s=x[i*240:(i+3)*240]
  ac=np.correlate(s,s,'full')[len(s)-1:]
  if ac[48:255].max()>.56*ac[0]:voiced.append(i)
 if not voiced:return x
 start=voiced[0]
 # Keep pre-voicing consonants and breaths directly attached to the word.
 low=rms<rms.max()*.029
 cuts=np.flatnonzero(np.convolve(low.astype(int),np.ones(6,dtype=int),'valid')==6)
 lead=cuts[cuts+6<=start]
 if start>20 and len(lead):
  head=min(start-11,int(lead[-1])+4)
 else:head=0
 end=n
 trail=cuts[cuts>voiced[-1]+9]
 if len(trail):end=int(trail[0])+5
 # Contract only the silent middle of long within-sentence pauses.
 y=x[max(0,head)*240:min(len(x),end*240+240)]
 spans=np.diff(np.r_[0,low.astype(int),0])
 for a,b in reversed(list(zip(np.flatnonzero(spans==1),np.flatnonzero(spans==-1)))):
  if b-a>32 and head<a<b<end:
   l=(a-head+10)*240;r=(b-head-10)*240
   y=np.r_[y[:l],np.linspace(1,0,120)*y[l:l+120]+np.linspace(0,1,120)*y[r:r+120],y[r+120:]]
 return y

def set_tempo(w,seconds,speed):
 w=clean_phrase(w)
 first,last=boundaries(w)
 x=np.ascontiguousarray(w[first:last],dtype='<f4')
 # Only modestly correct residual drift. Leave expressive phrasing intact.
 drift=(len(x)/RATE-.11)/seconds
 correction=float(np.clip(drift,.73,1.20)) if seconds>.9 else 1.
 factor=speed*correction
 if abs(factor-1)>.017 and len(x)>6000:
  cmd=[shutil.which('ffmpeg') or '/opt/homebrew/bin/ffmpeg','-hide_banner','-loglevel','error','-nostdin','-f','f32le','-ar','24000','-ac','1','-i','pipe:0','-af',f'atempo={factor:.6f}','-f','f32le','pipe:1']
  out=subprocess.run(cmd,input=x.tobytes(),capture_output=True,timeout=20,check=True)
  if out.stdout:x=np.frombuffer(out.stdout,dtype='<f4').copy()
 return np.pad(x,(720,720))
