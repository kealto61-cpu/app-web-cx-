"""Compile approved FR-CE-007/008 ReportLab designs into a browser vector template.
Usage: python scripts/compile-pasp-pdf.py /path/to/approved/templates
Requires pypdf. Does not process populated forms, only verified blank masters.
"""
from pathlib import Path
from pypdf import PdfReader
import json
import sys

base = Path(sys.argv[1])
out = {}
for key,name in [('consolidated','FR-CE-007_Consolidado_operativo_PASP.pdf'),('episode','FR-CE-008_Ficha_individual_seguimiento_PASP.pdf')]:
 out[key]=[]
 for page in PdfReader(base/name).pages:
  w,h=map(float,(page.mediabox.width,page.mediabox.height)); paths=[];labels=[];path=[];fill=[0,0,0];stroke=[0,0,0];width=1;size=8;bold=False;x=y=0
  for ops,operator in page.get_contents().operations:
   op=operator.decode();a=list(ops)
   if op=='rg':fill=[round(float(n)*255) for n in a]
   if op=='RG':stroke=[round(float(n)*255) for n in a]
   if op=='w':width=float(a[0])
   if op=='n':path=[]
   if op in ('m','l','c','re','h'):path.append(' '.join([*(format(float(n),'.5g') for n in a),op]))
   if op in ('B*','f*','S') and path:paths.append([fill,stroke,width,' '.join(path)+' '+op]);path=[]
   if op=='Tf':size=float(a[1]);bold=str(a[0]).startswith('/F2')
   if op=='Tm':x,y=map(float,a[4:6])
   if op=='Tj':labels.append([x,h-y,size,bold,fill,str(a[0])])
  fields={}
  for ann in page.get('/Annots',[]):
   f=ann.get_object()
   assert not f.get('/V'), "Use only blank approved templates"
   x1,y1,x2,y2=map(float,f['/Rect']);fields[str(f['/T'])]=[x1,h-y2,x2-x1,y2-y1,bool(int(f.get('/Ff',0))&4096)]
  out[key].append({'w':w,'h':h,'paths':paths,'labels':labels,'fields':fields})
assert len(out['consolidated'][0]['fields'])==91 and sum(len(x['fields']) for x in out['episode'])==93
Path('public/pasp-pdf-template.js').write_text('/* Generated from approved blank templates. */\nglobalThis.QxPaspPdfTemplate='+json.dumps(out,ensure_ascii=False,separators=(',',':'))+';\n')
