from PIL import Image, ImageDraw, ImageFont, ImageFilter
from reportlab.pdfgen import canvas
from pathlib import Path
import hashlib,base64,json
root=Path(__file__).resolve().parent
out=root/'recetas-fixture'
out.mkdir(exist_ok=True)
font='/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
bold='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
def png(name,lines,blur=False):
 im=Image.new('L',(760,460),255); d=ImageDraw.Draw(im)
 d.rectangle((16,16,744,444),outline=100,width=2)
 d.text((32,32),'EJEMPLO FICTICIO / NO VÁLIDO',font=ImageFont.truetype(bold,24),fill=20)
 d.text((32,90),'ORDEN DE PRUEBA',font=ImageFont.truetype(bold,30),fill=10)
 d.line((32,143,724,143),fill=80,width=2)
 for i,line in enumerate(lines):d.text((32,174+i*46),line,font=ImageFont.truetype(font,23),fill=0)
 d.text((32,405),'Sin paciente, firma, RUT ni datos personales.',font=ImageFont.truetype(font,16),fill=70)
 if blur: im=im.filter(ImageFilter.GaussianBlur(11))
 im.quantize(colors=32).save(out/name,optimize=True)
png('par.png',['Indicación: plantilla ortopédica tradicional.','Lateralidad: ambos pies.','Cantidad: un par.'])
png('generica.png',['Indicación: plantillas ortopédicas.','Lateralidad: ambos pies.','Cantidad: un par.'])
png('ilegible.png',['Indicación: texto de prueba no legible.','Lateralidad: sin información clara.'],True)
c=canvas.Canvas(str(out/'realce.pdf'),pagesize=(480,300),invariant=1)
c.setFont('Helvetica-Bold',16);c.drawString(24,264,'EJEMPLO FICTICIO / NO VÁLIDO')
c.setFont('Helvetica-Bold',21);c.drawString(24,224,'ORDEN DE PRUEBA')
c.line(24,204,454,204)
c.setFont('Helvetica',14)
for i,line in enumerate(['Indicación: realce de talón independiente.','Lateralidad: pie derecho.','Cantidad: una unidad.','Altura indicada del realce: 1,5 cm.']):c.drawString(24,176-i*28,line)
c.setFont('Helvetica',10);c.drawString(24,25,'Sin paciente, firma, RUT ni datos personales.');c.save()
fixtures={}
for id,name,mime in [('par','par.png','image/png'),('realce','realce.pdf','application/pdf'),('generica','generica.png','image/png'),('ilegible','ilegible.png','image/png')]:
 b=(out/name).read_bytes();fixtures[id]={'mime':mime,'filename':name,'sha256':hashlib.sha256(b).hexdigest(),'base64':base64.b64encode(b).decode()}
(root.parent/'supabase/functions/astor-ocr-pilot/fixtures.mjs').write_text('export const FIXTURES = Object.freeze('+json.dumps(fixtures,separators=(',',':'))+');\n')
print({k:(v['filename'],len(v['base64']),v['sha256'][:12]) for k,v in fixtures.items()})
