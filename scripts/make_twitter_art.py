#!/usr/bin/env python3
"""Generate Astra Twitter's small, original welcome artwork (Pillow only)."""
from math import hypot, sin, cos, pi
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H = 1200, 675
image = Image.new('RGB', (W, H))
pixels = image.load()
for y in range(H):
    for x in range(W):
        d = hypot((x - 760) / 1.05, y - 330)
        glow = max(0, 1 - d / 650)
        pixels[x, y] = (int(7 + 8 * glow), int(11 + 15 * glow), int(18 + 31 * glow))

layer = Image.new('RGBA', (W, H))
d = ImageDraw.Draw(layer)
for x in range(0, W, 55):
    d.line((x, 0, x, H), fill=(72, 133, 176, 14), width=1)
for y in range(0, H, 55):
    d.line((0, y, W, y), fill=(72, 133, 176, 14), width=1)
for r, color in [(255, (46, 165, 255, 52)), (310, (42, 128, 221, 28)), (370, (53, 110, 182, 16))]:
    d.ellipse((760-r, 330-r, 760+r, 330+r), outline=color, width=2)
for a in (15, 67, 124, 205, 253, 318):
    t = a * pi / 180
    x, y = 760 + 255*cos(t), 330 + 255*sin(t)
    d.ellipse((x-5,y-5,x+5,y+5), fill=(84, 210, 255, 240))
    d.ellipse((x-13,y-13,x+13,y+13), outline=(84, 210, 255, 65), width=2)
for x,y in [(150,120),(230,520),(395,92),(1050,120),(1100,510),(505,560),(940,570)]:
    d.line((x-7,y,x+7,y), fill=(94, 202, 255, 130), width=2)
    d.line((x,y-7,x,y+7), fill=(94, 202, 255, 130), width=2)
image = Image.alpha_composite(image.convert('RGBA'), layer)

outer = [(18.901,1.153),(22.581,1.153),(14.541,10.343),(24,22.846),(16.594,22.846),(10.794,15.262),(4.154,22.846),(.47,22.846),(9.07,13.011),(0,1.154),(7.594,1.154),(12.837,8.086)]
inner = [(17.61,20.644),(19.649,20.644),(6.486,3.24),(4.298,3.24)]
scale = 17
ox, oy = 550, 125
mask = Image.new('L', (W,H))
md = ImageDraw.Draw(mask)
md.polygon([(ox+x*scale,oy+y*scale) for x,y in outer], fill=255)
md.polygon([(ox+x*scale,oy+y*scale) for x,y in inner], fill=0)
logo = Image.new('RGB', (W,H))
lp = logo.load()
for y in range(H):
    for x in range(W):
        t = max(0,min(1,(x-550)/420*.7 + (y-120)/420*.3))
        lp[x,y] = (int(93 + (124-93)*t),int(220 + (103-220)*t),int(255 + (255-255)*t))
glow = Image.new('RGBA',(W,H),(43,174,255,0)); glow.putalpha(mask.filter(ImageFilter.GaussianBlur(24)).point(lambda v:int(v*.52)))
image = Image.alpha_composite(image,glow)
image.paste(logo,(0,0),mask)

text = Image.new('RGBA',(W,H)); td = ImageDraw.Draw(text)
font_path='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
small_path='/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
try:
    title=ImageFont.truetype(font_path,37); sub=ImageFont.truetype(small_path,15); tiny=ImageFont.truetype(font_path,13)
except OSError:
    title=sub=tiny=ImageFont.load_default()
td.rounded_rectangle((64,105,106,147),radius=13,fill=(24,155,240,255))
td.line((78,119,92,133),fill=(255,255,255,255),width=3); td.line((92,119,78,133),fill=(255,255,255,255),width=3)
td.text((119,106),'ASTRA',font=title,fill=(240,248,255,255),stroke_width=0)
td.text((65,160),'A NEW SPACE TO BE HEARD.',font=sub,fill=(135,163,190,255))
td.text((65,520),'01 / THE PUBLIC SQUARE',font=tiny,fill=(111,145,175,255))
td.text((65,544),'YOUR VOICE. YOUR SPACE.',font=tiny,fill=(68,196,255,255))
image=Image.alpha_composite(image,text)
output=Path(__file__).resolve().parents[1]/'docs/assets/twitter-welcome.png'
output.parent.mkdir(parents=True,exist_ok=True)
image.convert('RGB').save(output,optimize=True)
print(output)
