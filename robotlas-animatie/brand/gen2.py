# INHULL v2 – ronde romp met robotarm. Alles op een raster van 100.
WHITE, BLACK, ANTH = '#F5F5F3', '#0B0B0C', '#1D1E20'

# Beeldmerk (viewBox 0 0 100 100): romp = ronde U, arm hangt van het dek naar het laspunt.
_mid = [0]
def mark_body(c=WHITE, hw=8):
    _mid[0] += 1; m = f"jm{_mid[0]}"
    # scharnieren uitgespaard (mask), zodat ze ook transparant werken
    return f'''<defs><mask id="{m}" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
    <rect width="100" height="100" fill="#fff"/>
    <circle cx="50" cy="30" r="2.6" fill="#000"/><circle cx="33" cy="49" r="2.1" fill="#000"/>
  </mask></defs>
  <path d="M17 24V50a33 33 0 0 0 66 0V24" fill="none" stroke="{c}" stroke-width="{hw}" stroke-linecap="round"/>
  <g mask="url(#{m})">
    <g fill="none" stroke="{c}" stroke-linecap="round" stroke-linejoin="round">
      <path d="M50 30L33 49" stroke-width="8.5"/>
      <path d="M33 49L57 58" stroke-width="7"/>
      <path d="M57 58L61 68.5" stroke-width="4"/>
    </g>
    <g fill="{c}">
      <rect x="40" y="19" width="20" height="5.5" rx="2.75"/>
      <circle cx="50" cy="30" r="7.2"/>
      <circle cx="33" cy="49" r="6"/>
      <circle cx="57" cy="58" r="4"/>
    </g>
  </g>
  <circle cx="62.6" cy="73.2" r="2.4" fill="{c}"/>'''

# Woordmerk: lijndikte 9, kaphoogte 60, ronde U, ruime spatiëring.
S = 10; h = S / 2
def letters():
    d = []
    def I(x): d.append(f"M{x+h} 0V60")
    def N(x): d.append(f"M{x+h} 60V0L{x+45-h} 60V0")
    def H(x): d.append(f"M{x+h} 0V60M{x+45-h} 0V60M{x+h} 30H{x+45-h}")
    def L(x): d.append(f"M{x+h} 0V{60-h}H{x+34}")
    I(0); N(23); H(82); L(223); L(271)
    return " ".join(d)
WM = letters(); WM_W = 305
SC = 61.5 / 67  # romp-U geschaald naar kaphoogte, kiel 1,5 onder de basislijn
U_GLYPH = lambda c: f'<g transform="translate({141 - 13*SC:.3f} {-20*SC:.3f}) scale({SC:.4f})">{mark_body(c, 11)}</g>'

def wordmark(c=WHITE):
    return (f'<defs><clipPath id="cap"><rect x="-1" y="0" width="{WM_W+2}" height="60"/></clipPath></defs>'
            f'<path clip-path="url(#cap)" d="{WM}" fill="none" stroke="{c}" stroke-width="{S}" stroke-linejoin="miter" stroke-miterlimit="10"/>' + U_GLYPH(c))

def svg(vb, body, bg=None, rx=0):
    x, y, w, hh = vb
    b = f'<rect x="{x}" y="{y}" width="{w}" height="{hh}" rx="{rx}" fill="{bg}"/>' if bg else ''
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x} {y} {w} {hh}">{b}{body}</svg>\n'

def lockup(c=WHITE):  # beeldmerk links, woordmerk rechts; merk-hoogte = 1,25 × kaphoogte
    return (f'<g transform="translate(-11.1 -17.6) scale(0.925)">{mark_body(c)}</g>'
            f'<g transform="translate(92 0)">{wordmark(c)}</g>')

def lockup_robotics(c=WHITE):
    # woordmerk + ROBOTICS eronder, over de volle breedte gespatieerd
    sub = (f'<text x="1" y="93" fill="{c}" font-family="Helvetica Neue, Helvetica, Inter, Arial, sans-serif" '
           f'font-size="20" font-weight="600" textLength="{WM_W - 2}" lengthAdjust="spacing">ROBOTICS</text>')
    return wordmark(c) + sub

files = {
  'inhull-robotics-white.svg': svg((0, -1, WM_W, 96), lockup_robotics(WHITE)),
  'inhull-robotics-black.svg': svg((0, -1, WM_W, 96), lockup_robotics(BLACK)),
  'inhull-logo-white.svg': svg((0, -1, WM_W, 64), wordmark(WHITE)),
  'inhull-logo-black.svg': svg((0, -1, WM_W, 64), wordmark(BLACK)),
  'inhull-mark-white.svg': svg((12, 15, 76, 76), mark_body(WHITE)),
  'inhull-mark-black.svg': svg((12, 15, 76, 76), mark_body(BLACK)),
  'inhull-icon.svg': svg((0, 0, 100, 100), f'<g transform="translate(9 3.5) scale(0.82)">{mark_body(WHITE)}</g>', ANTH, 22.5),
}
if __name__ == '__main__':
    import os
    for f in os.listdir('.'):
        if f.startswith('inhull-') and f.endswith('.svg'): os.remove(f)
    for k, v in files.items(): open(k, 'w').write(v)
    print('ok')
