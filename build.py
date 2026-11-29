import re
parts=[]
for f in ['data','sprites','engine','farm','gfx','maps','view3d','world','places','main']:
    s=open(f'src/{f}.js').read()
    s=re.sub(r'^import .*$','',s,flags=re.M)
    s=re.sub(r'^export ','',s,flags=re.M)
    parts.append(f'// ===== {f}.js =====\n'+s)
t=open('template.html').read().replace('/*__CODE__*/','\n'.join(parts))
open('index.html','w').write(t)
print(len(t))
