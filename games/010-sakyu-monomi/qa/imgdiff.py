#!/usr/bin/env python3
import sys
from PIL import Image
if len(sys.argv)<3: raise SystemExit(2)
a=Image.open(sys.argv[1]).convert('RGB').resize((640,360)); b=Image.open(sys.argv[2]).convert('RGB').resize((640,360))
pa=list(a.getdata());pb=list(b.getdata());n=len(pa);ch=0
for x,y in zip(pa,pb):
    if max(abs(x[0]-y[0]),abs(x[1]-y[1]),abs(x[2]-y[2]))>=18: ch+=1
print(f'{ch/n:.6f}')
