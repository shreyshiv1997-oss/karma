from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from datetime import datetime, timezone
from html import escape
import re, uuid, markdown
from PIL import Image, ImageDraw, ImageFont
from reportlab.lib.pagesizes import inch
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.colors import HexColor
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, PageBreak, Preformatted
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from html.parser import HTMLParser

ROOT=Path(__file__).resolve().parent
TITLE='The Interview Edit Kit'
SUBTITLE='Use AI Where It Helps to Turn Long Recordings into Clear Videos, Accurate Captions, and Shorts'
AUTHOR='Shrey Shivhare'
SRC=ROOT/'manuscript.md'
source=SRC.read_text()
# Reflowable EPUB. Separate content at top-level headings.
sections=[]
for i,part in enumerate(re.split(r'(?m)(?=^# )',source)):
    part=part.strip()
    if not part: continue
    m=re.match(r'^# (.+)',part); title=m.group(1) if m else TITLE
    sections.append((f's{i+1}',title,part))
css='body{font-family:serif;line-height:1.45;margin:5%;}h1,h2,h3{font-family:sans-serif;line-height:1.2;}blockquote{margin:1em 1.5em;color:#333;}pre{white-space:pre-wrap;background:#f2f2f2;padding:.7em;}table{border-collapse:collapse;width:100%;font-size:.9em;}td,th{border:1px solid #999;padding:.3em;vertical-align:top;}'
out=ROOT
with ZipFile(out/'The-Interview-Edit-Kit.epub','w') as z:
    z.writestr('mimetype','application/epub+zip',compress_type=0)
    z.writestr('META-INF/container.xml','''<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>''')
    z.writestr('OEBPS/style.css',css)
    manifest=[]; spine=[]; nav=[]
    for ident,title,md in sections:
        body=markdown.markdown(md,extensions=['tables','fenced_code','sane_lists'])
        x=f'<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>{escape(title)}</title><link rel="stylesheet" href="style.css"/></head><body>{body}</body></html>'
        z.writestr(f'OEBPS/{ident}.xhtml',x)
        manifest.append(f'<item id="{ident}" href="{ident}.xhtml" media-type="application/xhtml+xml"/>')
        spine.append(f'<itemref idref="{ident}"/>'); nav.append(f'<li><a href="{ident}.xhtml">{escape(title)}</a></li>')
    z.writestr('OEBPS/nav.xhtml','<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Contents</title></head><body><nav epub:type="toc"><h1>Contents</h1><ol>'+''.join(nav)+'</ol></nav></body></html>')
    manifest.append('<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="css" href="style.css" media-type="text/css"/>')
    modified=datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    z.writestr('OEBPS/content.opf',f'''<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid" xml:lang="en"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="uid">urn:uuid:{uuid.uuid4()}</dc:identifier><dc:title>{TITLE}</dc:title><dc:creator>{AUTHOR}</dc:creator><dc:language>en</dc:language><dc:description>{SUBTITLE}</dc:description><meta property="dcterms:modified">{modified}</meta></metadata><manifest>{''.join(manifest)}</manifest><spine>{''.join(spine)}</spine></package>''')
# Front cover / ebook image, composited title and author.
im=Image.open(ROOT/'cover-art.png').convert('RGB'); w,h=im.size; ar=2/3
if w/h>ar:
    nw=int(h*ar); x=(w-nw)//2; im=im.crop((x,0,x+nw,h))
else:
    nh=int(w/ar); y=(h-nh)//2; im=im.crop((0,y,w,y+nh))
im=im.resize((1600,2400),Image.Resampling.LANCZOS); d=ImageDraw.Draw(im)
d.rounded_rectangle((85,110,1515,1000),radius=36,fill=(7,19,39)); d.rounded_rectangle((100,1940,1500,2290),radius=30,fill=(7,19,39))
fb='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'; fr='/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
titlefont=ImageFont.truetype(fb,112); small=ImageFont.truetype(fr,43); authorfont=ImageFont.truetype(fb,54)
def centered(text,font,y,color,maxw=1320):
    words=text.split(); lines=[]; line=''
    for word in words:
        trial=(line+' '+word).strip()
        if d.textbbox((0,0),trial,font=font)[2] <= maxw: line=trial
        else: lines.append(line); line=word
    if line: lines.append(line)
    for line in lines:
        b=d.textbbox((0,0),line,font=font); d.text(((1600-(b[2]-b[0]))/2,y),line,font=font,fill=color); y+=int((b[3]-b[1])*1.18)
    return y
py=centered(TITLE,titlefont,230,(255,255,255)); centered('USE AI WHERE IT HELPS',small,py+45,(255,171,113)); centered('Clear videos. Accurate captions. Shorts that keep their context.',small,py+150,(248,248,242),1280); centered(AUTHOR,authorfont,2050,(255,255,255))
im.save(out/'The-Interview-Edit-Kit-ebook-cover.jpg',quality=94,dpi=(300,300),optimize=True)
# Print interior 6x9 draft
pdfmetrics.registerFont(TTFont('DV','/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf')); pdfmetrics.registerFont(TTFont('DVB','/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'))
styles=getSampleStyleSheet(); styles.add(ParagraphStyle(name='BodyK',fontName='DV',fontSize=8.4,leading=12,spaceAfter=6)); styles.add(ParagraphStyle(name='H1K',fontName='DVB',fontSize=18,leading=22,spaceBefore=9,spaceAfter=11,keepWithNext=True,textColor=HexColor('#153a55'))); styles.add(ParagraphStyle(name='H2K',fontName='DVB',fontSize=12,leading=16,spaceBefore=8,spaceAfter=5,keepWithNext=True,textColor=HexColor('#174a6e'))); styles.add(ParagraphStyle(name='CodeK',fontName='DV',fontSize=7,leading=9,backColor=HexColor('#f2f3f5'),borderPadding=6,spaceAfter=8))
class P(HTMLParser):
 def __init__(self): super().__init__(); self.out=[]; self.tag=None; self.buf=''
 def handle_starttag(self,t,a):
  if t in ('h1','h2','h3','p','blockquote','pre','li','td','th'): self.tag=t; self.buf=''
  elif t=='br': self.buf+=' '
 def handle_data(self,s):
  if self.tag:self.buf+=s
 def handle_endtag(self,t):
  if t=='li' and self.tag=='li':
   if self.buf.strip(): self.out.append(Paragraph('• '+self.buf.strip(),styles['BodyK']))
   self.tag=None;self.buf='';return
  if t in ('td','th') and self.tag==t:
   if self.buf.strip():self.out.append(Paragraph(('▪ ' if t=='th' else '– ')+self.buf.strip(),styles['BodyK']))
   self.tag=None;self.buf='';return
  if t==self.tag and self.tag:
   text=self.buf.strip()
   if text:
    if t=='h1':
     if self.out:self.out.append(PageBreak())
     self.out.append(Paragraph(text,styles['H1K']))
    elif t in ('h2','h3'):self.out.append(Paragraph(text,styles['H2K']))
    elif t=='pre':self.out.append(Preformatted(text,styles['CodeK'],maxLineLength=82))
    elif t=='blockquote':self.out.append(Paragraph('<i>'+text+'</i>',styles['BodyK']))
    else:self.out.append(Paragraph(text,styles['BodyK']))
   self.tag=None;self.buf=''
html=markdown.markdown(source,extensions=['tables','fenced_code','sane_lists']); parser=P();parser.feed(html)
def footer(c,doc):
 c.saveState()
 if doc.page>1:
  c.setFont('DV',7);c.setFillColor(HexColor('#53616c'));c.drawString(doc.leftMargin,.36*inch,TITLE);c.drawRightString(6*inch-doc.rightMargin,.36*inch,str(doc.page))
 c.restoreState()
doc=SimpleDocTemplate(str(out/'The-Interview-Edit-Kit-6x9-interior-draft.pdf'),pagesize=(6*inch,9*inch),leftMargin=.68*inch,rightMargin=.62*inch,topMargin=.62*inch,bottomMargin=.72*inch,title=TITLE,author=AUTHOR,subject=SUBTITLE)
doc.build(parser.out,onFirstPage=footer,onLaterPages=footer)
# consolidated source copy
(ROOT/'The-Interview-Edit-Kit-manuscript.md').write_text(source)
# zip deliverables/resources
files=['The-Interview-Edit-Kit.epub','The-Interview-Edit-Kit-6x9-interior-draft.pdf','The-Interview-Edit-Kit-ebook-cover.jpg','The-Interview-Edit-Kit-manuscript.md','KDP-listing.md','README.md']
with ZipFile(out/'The-Interview-Edit-Kit-KDP-draft-package.zip','w',ZIP_DEFLATED) as z:
 for name in files:z.write(out/name,name)
 for p in (out/'resources').glob('*'):
  if p.is_file():z.write(p,'resources/'+p.name)
print('Built package files; EPUB sections:',len(sections))
