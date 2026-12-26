from pathlib import Path
import langdetect,json,math,re
root=Path(langdetect.__file__).parent/'profiles'
a,b=[json.loads((root/lang).read_text()) for lang in ['en','id']]
def freq(m,w):return m['freq'].get(w,0)/m['n_words'][len(w)-1]+.000012
coefs={}
for g in sorted(set(a['freq'])|set(b['freq'])):
 if len(g)<2 or not re.fullmatch('[ a-z]+',g):continue
 v=math.log(freq(a,g)/freq(b,g))
 if abs(v)>.28:coefs[g]=round(max(-3.5,min(3.5,v)),2)
Path('assets/grams.js').write_text('// Log odds derived from the installed langdetect English and Indonesian profiles.\nconst languageOdds='+json.dumps(coefs,separators=(',',':'))+';\n')
