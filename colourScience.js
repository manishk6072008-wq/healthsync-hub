// sRGB to CIELAB and Delta E 2000 utilities.
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
function pivotRgb(v) { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
function pivotXyz(v) { return v > 0.008856 ? Math.cbrt(v) : (7.787 * v) + 16 / 116 }
export function rgbToLab(red, green, blue) {
  const r = pivotRgb(red), g = pivotRgb(green), b = pivotRgb(blue)
  const x = (r * 0.4124564 + g * 0.3575761 + b * 0.1804375) / 0.95047
  const y = (r * 0.2126729 + g * 0.7151522 + b * 0.0721750)
  const z = (r * 0.0193339 + g * 0.1191920 + b * 0.9503041) / 1.08883
  const fx = pivotXyz(x), fy = pivotXyz(y), fz = pivotXyz(z)
  return { L: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz) }
}
export function luminance(r, g, b) { return 0.2126 * pivotRgb(r) * 255 + 0.7152 * pivotRgb(g) * 255 + 0.0722 * pivotRgb(b) * 255 }
export function rgbDistance(a, b) { return Math.sqrt((a.red-b.red)**2 + (a.green-b.green)**2 + (a.blue-b.blue)**2) }
export function deltaE2000(lab1, lab2) {
  const { L: L1, a: a1, b: b1 } = lab1, { L: L2, a: a2, b: b2 } = lab2
  const C1 = Math.hypot(a1,b1), C2 = Math.hypot(a2,b2), Cbar = (C1+C2)/2
  const G = 0.5 * (1 - Math.sqrt(Cbar**7/(Cbar**7+25**7)))
  const ap1 = (1+G)*a1, ap2 = (1+G)*a2
  const cp1 = Math.hypot(ap1,b1), cp2 = Math.hypot(ap2,b2)
  const hp = (a,b) => { let h = Math.atan2(b,a)*180/Math.PI; return h < 0 ? h+360 : h }
  const h1 = hp(ap1,b1), h2 = hp(ap2,b2)
  const dL = L2-L1, dC = cp2-cp1
  let dh = 0
  if (cp1*cp2 !== 0) { dh = h2-h1; if (dh > 180) dh -= 360; if (dh < -180) dh += 360 }
  const dH = 2*Math.sqrt(cp1*cp2)*Math.sin(dh*Math.PI/360)
  const Lbar = (L1+L2)/2, cpbar = (cp1+cp2)/2
  let hbar = h1+h2
  if (cp1*cp2 === 0) hbar = h1+h2
  else if (Math.abs(h1-h2) <= 180) hbar = (h1+h2)/2
  else if (h1+h2 < 360) hbar = (h1+h2+360)/2
  else hbar = (h1+h2-360)/2
  const T = 1-0.17*Math.cos((hbar-30)*Math.PI/180)+0.24*Math.cos(2*hbar*Math.PI/180)+0.32*Math.cos((3*hbar+6)*Math.PI/180)-0.20*Math.cos((4*hbar-63)*Math.PI/180)
  const SL = 1+0.015*(Lbar-50)**2/Math.sqrt(20+(Lbar-50)**2)
  const SC = 1+0.045*cpbar, SH = 1+0.015*cpbar*T
  const RT = -2*Math.sqrt(cpbar**7/(cpbar**7+25**7))*Math.sin(60*Math.exp(-((hbar-275)/25)**2)*Math.PI/180)
  const x = dL/SL, y = dC/SC, z = dH/SH
  return Math.sqrt(Math.max(0, x*x+y*y+z*z+RT*y*z))
}
