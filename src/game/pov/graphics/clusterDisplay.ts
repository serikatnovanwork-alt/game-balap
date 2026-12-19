/**
 * =============================================================================
 *  POV / JURNAL GRAFIKA KOMPUTER — Klaster Instrumen Kanvas (Canvas Texture)
 * =============================================================================
 *
 *  Dasar teknis:
 *  • DYNAMIC CANVAS TEXTURE — instrumen (speedometer, tachometer, gear, nitro)
 *    digambar ke <canvas> 2D lalu diunggah sebagai tekstur GPU; tiga.js hanya
 *    mengunggah ulang saat `needsUpdate` (dirottle 20 Hz — cukup untuk jarum
 *    analog, hemat bandwidth upload).
 *  • sRGB COLOR SPACE + ANISOTROPIC FILTERING — peta ditandai sRGB agar
 *    warna tidak "pucat" di pipeline linear; anisotropy mempertajam klaster
 *    yang dilihat pada sudut miring dari mata pembalap.
 *  • Pembacaan kontras tinggi: jarum & angka dirancang mengikuti prinsip
 *    legibility instrument cluster SAE J211 (kontras, ukuran sudut visual).
 */

import type { ClusterTheme, CockpitProfile } from '../cockpitProfiles';

export interface ClusterTelemetry {
  speedKmh: number;
  rpm: number;
  maxRpm: number;
  gear: string;
  nitro: number;
  nitroActive: boolean;
  timeSec: number;
  carTitle: string;
}

function drawAnalogDial(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  normValue: number,
  options: {
    ringColor: string;
    faceColor: string;
    tickColor: string;
    redlineStart?: number;
    needleColor: string;
    label: string;
    subLabel: string;
    maxTickLabel: number;
    stepCount: number;
  },
): void {
  const startAng = Math.PI * 0.76;
  const sweepAng = Math.PI * 1.48;

  // Metallic bezel ring
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 4, 0, Math.PI * 2);
  ctx.fillStyle = options.ringColor;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = options.faceColor;
  ctx.fill();

  // Optional redline arc
  if (options.redlineStart !== undefined) {
    const rStart = startAng + sweepAng * options.redlineStart;
    const rEnd = startAng + sweepAng;
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 6, rStart, rEnd);
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 6;
    ctx.stroke();
  }

  // Ticks and numbers
  for (let i = 0; i <= options.stepCount; i++) {
    const f = i / options.stepCount;
    const ang = startAng + sweepAng * f;
    const isRed = options.redlineStart !== undefined && f >= options.redlineStart;
    const inner = radius - 14;
    const outer = radius - 4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * inner, cy + Math.sin(ang) * inner);
    ctx.lineTo(cx + Math.cos(ang) * outer, cy + Math.sin(ang) * outer);
    ctx.strokeStyle = isRed ? '#ef4444' : options.tickColor;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    if (i % 2 === 0 || options.stepCount <= 8) {
      const tx = cx + Math.cos(ang) * (radius - 25);
      const ty = cy + Math.sin(ang) * (radius - 25);
      ctx.fillStyle = isRed ? '#fca5a5' : options.tickColor;
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(Math.round(f * options.maxTickLabel)), tx, ty);
    }
  }

  // Labels
  ctx.fillStyle = options.tickColor;
  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(options.label, cx, cy + radius * 0.42);
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 10px sans-serif';
  ctx.fillText(options.subLabel, cx, cy + radius * 0.62);

  // Sweeping physical needle with subtle redline flutter
  const clamped = Math.max(0, Math.min(1.03, normValue));
  const needleAng = startAng + sweepAng * clamped;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(needleAng);
  ctx.beginPath();
  ctx.moveTo(-10, -2.5);
  ctx.lineTo(radius - 11, 0);
  ctx.lineTo(-10, 2.5);
  ctx.closePath();
  ctx.fillStyle = options.needleColor;
  ctx.fill();
  ctx.restore();

  // Center cap
  ctx.beginPath();
  ctx.arc(cx, cy, 7, 0, Math.PI * 2);
  ctx.fillStyle = options.ringColor;
  ctx.fill();
}

function drawF1Oled(ctx: CanvasRenderingContext2D, w: number, h: number, p: ClusterTelemetry, rpmNorm: number): void {
  ctx.fillStyle = '#05080f';
  ctx.fillRect(0, 0, w, h);

  // 15-LED FIA style RPM top bar
  for (let i = 0; i < 15; i++) {
    const frac = (i + 1) / 15;
    const lit = rpmNorm >= frac - 0.03;
    const col = i < 5 ? '#22c55e' : i < 10 ? '#ef4444' : '#38bdf8';
    ctx.fillStyle = lit ? col : '#182132';
    ctx.beginPath();
    ctx.arc(30 + i * 32.3, 22, 9, 0, Math.PI * 2);
    ctx.fill();
  }

  // Massive center gear box
  ctx.fillStyle = '#0e1726';
  ctx.fillRect(198, 44, 116, 114);
  ctx.strokeStyle = rpmNorm > 0.9 ? '#38bdf8' : '#22c55e';
  ctx.lineWidth = 4;
  ctx.strokeRect(198, 44, 116, 114);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 82px Chakra Petch, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(p.gear, 256, 104);

  // Left: Speed + DRS/RPM
  ctx.textAlign = 'right';
  ctx.fillStyle = '#22c55e';
  ctx.font = 'bold 14px monospace';
  ctx.fillText('KM/H', 180, 62);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 56px Chakra Petch, sans-serif';
  ctx.fillText(String(Math.round(p.speedKmh)), 180, 108);
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 14px monospace';
  ctx.fillText(`RPM ${Math.round(p.rpm)}`, 180, 148);

  // Right: ERS / Nitro deployment
  ctx.textAlign = 'left';
  ctx.fillStyle = p.nitroActive ? '#38bdf8' : '#facc15';
  ctx.font = 'bold 15px monospace';
  ctx.fillText(p.nitroActive ? 'ERS DEPLOY' : 'ERS SOC', 332, 62);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(332, 76, 156, 26);
  ctx.fillStyle = p.nitroActive ? '#38bdf8' : '#facc15';
  ctx.fillRect(332, 76, 156 * (Math.max(0, Math.min(100, p.nitro)) / 100), 26);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 24px monospace';
  ctx.fillText(`${Math.round(p.nitro)}%`, 332, 130);

  ctx.fillStyle = '#64748b';
  ctx.font = 'bold 13px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('MODE: RACE  |  BBAL 56.5%  |  DIFF 6', 256, 178);
}

function drawMotecRace(ctx: CanvasRenderingContext2D, w: number, h: number, p: ClusterTelemetry, rpmNorm: number, accent: string): void {
  ctx.fillStyle = '#070a10';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  // Stepped motorsport RPM sweep bar
  const segs = 28;
  for (let i = 0; i < segs; i++) {
    const f = (i + 1) / segs;
    const x = 18 + i * 17;
    const barH = 14 + Math.min(28, i * 1.15);
    const lit = rpmNorm >= f - 0.02;
    ctx.fillStyle = lit ? (f > 0.86 ? '#ef4444' : f > 0.68 ? '#f59e0b' : '#22c55e') : '#1a2230';
    ctx.fillRect(x, 54 - barH, 13, barH);
  }

  // Left: Speed + TC/ABS motorsport badges
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(18, 66, 174, 96);
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 13px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('SPEED KM/H', 28, 84);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 54px Chakra Petch, sans-serif';
  ctx.fillText(String(Math.round(p.speedKmh)), 28, 128);
  ctx.fillStyle = '#22c55e';
  ctx.font = 'bold 12px monospace';
  ctx.fillText('TC 2   ABS 3   MAP 1', 28, 152);

  // Center Gear
  ctx.fillStyle = rpmNorm > 0.91 ? '#dc2626' : '#111827';
  ctx.fillRect(204, 66, 104, 96);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.strokeRect(204, 66, 104, 96);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 74px Chakra Petch, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(p.gear, 256, 118);

  // Right: Boost / Nitro + Temps
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(320, 66, 174, 96);
  ctx.textAlign = 'left';
  ctx.fillStyle = p.nitroActive ? '#38bdf8' : '#f59e0b';
  ctx.font = 'bold 13px monospace';
  ctx.fillText(p.nitroActive ? 'PUSH-TO-PASS ON' : 'PUSH-TO-PASS', 330, 84);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(330, 96, 152, 20);
  ctx.fillStyle = p.nitroActive ? '#38bdf8' : '#f59e0b';
  ctx.fillRect(330, 96, 152 * (p.nitro / 100), 20);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = 'bold 12px monospace';
  ctx.fillText(`OIL 98C   WTR 86C`, 330, 146);

  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 12px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`MOTEC TELEMETRY  •  ${p.carTitle.slice(0, 26).toUpperCase()}`, 256, 178);
}

function drawSupercarTach(ctx: CanvasRenderingContext2D, w: number, h: number, p: ClusterTelemetry, rpmNorm: number, accent: string): void {
  ctx.fillStyle = '#080b12';
  ctx.fillRect(0, 0, w, h);

  // Iconic Center Circular Tachometer (Ferrari Giallo / Porsche / Lambo feel)
  const isYellow = accent.toLowerCase() === '#facc15';
  drawAnalogDial(ctx, 256, 98, 78, rpmNorm, {
    ringColor: '#94a3b8',
    faceColor: isYellow ? '#eab308' : '#111622',
    tickColor: isYellow ? '#111827' : '#f8fafc',
    redlineStart: 0.82,
    needleColor: '#dc2626',
    label: `GEAR ${p.gear}`,
    subLabel: 'x1000 RPM',
    maxTickLabel: 9,
    stepCount: 9,
  });

  // Left Pod: Speed + Mode
  ctx.textAlign = 'right';
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 54px Chakra Petch, sans-serif';
  ctx.fillText(String(Math.round(p.speedKmh)), 156, 98);
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText('KM/H', 156, 128);
  ctx.fillStyle = accent;
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText('RACE MODE', 156, 154);

  // Right Pod: Nitro + Car Name
  ctx.textAlign = 'left';
  ctx.fillStyle = p.nitroActive ? '#38bdf8' : '#cbd5e1';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText(p.nitroActive ? 'NITRO ACTIVE' : 'NITRO BOOST', 356, 76);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(356, 92, 134, 18);
  ctx.fillStyle = p.nitroActive ? '#38bdf8' : accent;
  ctx.fillRect(356, 92, 134 * (p.nitro / 100), 18);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 16px monospace';
  ctx.fillText(`${Math.round(p.nitro)}%`, 356, 130);
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText(p.carTitle.slice(0, 18).toUpperCase(), 356, 156);
}

function drawHypercarDigital(ctx: CanvasRenderingContext2D, w: number, h: number, p: ClusterTelemetry, rpmNorm: number, accent: string): void {
  ctx.fillStyle = '#060911';
  ctx.fillRect(0, 0, w, h);

  // Sweeping twin geometric aerospace RPM wing arcs
  const cx = 256;
  const cy = 112;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(cx, cy, 84, Math.PI * 0.82, Math.PI * 2.18);
  ctx.strokeStyle = '#1a2335';
  ctx.stroke();

  const endAng = Math.PI * 0.82 + Math.PI * 1.36 * rpmNorm;
  ctx.beginPath();
  ctx.arc(cx, cy, 84, Math.PI * 0.82, endAng);
  ctx.strokeStyle = rpmNorm > 0.86 ? '#ef4444' : accent;
  ctx.stroke();

  // Center floating speed & gear
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 58px Chakra Petch, sans-serif';
  ctx.fillText(String(Math.round(p.speedKmh)), cx, 98);
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('KM/H', cx, 132);

  // Gear Jewel at bottom center
  ctx.fillStyle = accent;
  ctx.font = 'bold 26px Chakra Petch, sans-serif';
  ctx.fillText(`G${p.gear}`, cx, 166);

  // Left wing: Power output kW/HP bar
  ctx.textAlign = 'left';
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 12px monospace';
  ctx.fillText('AERO DRAG: LOW', 20, 62);
  ctx.fillStyle = accent;
  ctx.fillText(`HP ${Math.round(280 + rpmNorm * 1320)}`, 20, 88);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(20, 102, 118, 12);
  ctx.fillStyle = accent;
  ctx.fillRect(20, 102, 118 * rpmNorm, 12);

  // Right wing: Nitro/Boost
  ctx.textAlign = 'right';
  ctx.fillStyle = p.nitroActive ? '#38bdf8' : '#94a3b8';
  ctx.fillText(p.nitroActive ? 'OVERBOOST' : 'NITRO', w - 20, 62);
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(`${Math.round(p.nitro)}%`, w - 20, 88);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(w - 138, 102, 118, 12);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(w - 138 + 118 * (1 - p.nitro / 100), 102, 118 * (p.nitro / 100), 12);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#64748b';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText(p.carTitle.slice(0, 30).toUpperCase(), 256, 18);
}

function drawEvFuturistic(ctx: CanvasRenderingContext2D, w: number, h: number, p: ClusterTelemetry, rpmNorm: number): void {
  ctx.fillStyle = '#040914';
  ctx.fillRect(0, 0, w, h);

  // Sleek cyan grid accent lines
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(16, 36);
  ctx.lineTo(w - 16, 36);
  ctx.moveTo(16, h - 26);
  ctx.lineTo(w - 16, h - 26);
  ctx.stroke();

  // Left: Motor Power % Arc
  drawAnalogDial(ctx, 110, 104, 56, rpmNorm, {
    ringColor: '#38bdf8',
    faceColor: '#071224',
    tickColor: '#bae6fd',
    needleColor: '#38bdf8',
    label: 'POWER',
    subLabel: 'kW x100',
    maxTickLabel: 14,
    stepCount: 7,
  });

  // Center: Minimalist crisp EV Speed
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 64px Chakra Petch, sans-serif';
  ctx.fillText(String(Math.round(p.speedKmh)), 256, 94);
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText(`KM/H   •   DRIVE ${p.gear}`, 256, 138);

  // Right: Battery / Overboost SOC ring
  drawAnalogDial(ctx, 402, 104, 56, p.nitro / 100, {
    ringColor: p.nitroActive ? '#22d3ee' : '#0284c7',
    faceColor: '#071224',
    tickColor: '#bae6fd',
    needleColor: '#22d3ee',
    label: p.nitroActive ? 'OVERDRIVE' : 'BOOST',
    subLabel: 'SOC %',
    maxTickLabel: 100,
    stepCount: 5,
  });

  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 13px monospace';
  ctx.fillText(`QUAD-MOTOR TORQUE VECTORING  •  ${p.carTitle.slice(0, 22).toUpperCase()}`, 256, 20);
}

function drawGtDualAnalog(ctx: CanvasRenderingContext2D, w: number, h: number, p: ClusterTelemetry, rpmNorm: number, accent: string): void {
  ctx.fillStyle = '#0a0d14';
  ctx.fillRect(0, 0, w, h);

  drawAnalogDial(ctx, 114, 98, 72, Math.min(1, p.speedKmh / 360), {
    ringColor: '#cbd5e1',
    faceColor: '#121722',
    tickColor: '#e2e8f0',
    needleColor: '#ef4444',
    label: String(Math.round(p.speedKmh)),
    subLabel: 'KM/H',
    maxTickLabel: 360,
    stepCount: 9,
  });

  drawAnalogDial(ctx, 398, 98, 72, rpmNorm, {
    ringColor: '#cbd5e1',
    faceColor: '#121722',
    tickColor: '#e2e8f0',
    redlineStart: 0.84,
    needleColor: '#ef4444',
    label: `GEAR ${p.gear}`,
    subLabel: 'RPM x1000',
    maxTickLabel: 9,
    stepCount: 9,
  });

  // Center TFT strip
  ctx.fillStyle = '#111827';
  ctx.fillRect(204, 34, 104, 128);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.strokeRect(204, 34, 104, 128);

  ctx.textAlign = 'center';
  ctx.fillStyle = accent;
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText('GT SPORT', 256, 54);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 46px Chakra Petch, sans-serif';
  ctx.fillText(p.gear, 256, 100);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(216, 134, 80, 12);
  ctx.fillStyle = p.nitroActive ? '#38bdf8' : accent;
  ctx.fillRect(216, 134, 80 * (p.nitro / 100), 12);
}

function drawLuxuryChronometer(ctx: CanvasRenderingContext2D, w: number, h: number, p: ClusterTelemetry, rpmNorm: number): void {
  // Bespoke Rolls-Royce / Maybach champagne & obsidian chronometer binnacle
  ctx.fillStyle = '#0e0c0a';
  ctx.fillRect(0, 0, w, h);

  // Left: Classic Speedometer
  drawAnalogDial(ctx, 118, 98, 72, Math.min(1, p.speedKmh / 320), {
    ringColor: '#d4af37',
    faceColor: '#191613',
    tickColor: '#f3e7cf',
    needleColor: '#f5d07a',
    label: String(Math.round(p.speedKmh)),
    subLabel: 'KM/H',
    maxTickLabel: 320,
    stepCount: 8,
  });

  // Right: Iconic "POWER RESERVE" dial (drops from 100% as throttle/RPM climbs!)
  const reserve = Math.max(0.05, 1.0 - rpmNorm * 0.88);
  drawAnalogDial(ctx, 394, 98, 72, reserve, {
    ringColor: '#d4af37',
    faceColor: '#191613',
    tickColor: '#f3e7cf',
    needleColor: '#f5d07a',
    label: `${Math.round(reserve * 100)}%`,
    subLabel: 'POWER RESERVE',
    maxTickLabel: 100,
    stepCount: 5,
  });

  // Center bespoke emblem plaque
  ctx.fillStyle = '#171411';
  ctx.fillRect(208, 42, 96, 112);
  ctx.strokeStyle = '#c8a452';
  ctx.lineWidth = 2;
  ctx.strokeRect(208, 42, 96, 112);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#d4af37';
  ctx.font = 'bold 11px serif';
  ctx.fillText('BESPOKE', 256, 60);
  ctx.fillStyle = '#f8f2e4';
  ctx.font = 'bold 42px serif';
  ctx.fillText(p.gear, 256, 102);
  ctx.fillStyle = '#c8a452';
  ctx.font = 'bold 11px sans-serif';
  ctx.fillText(`BOOST ${Math.round(p.nitro)}%`, 256, 138);
}

function drawSuvWidescreen(ctx: CanvasRenderingContext2D, w: number, h: number, p: ClusterTelemetry, rpmNorm: number, accent: string): void {
  ctx.fillStyle = '#090c13';
  ctx.fillRect(0, 0, w, h);

  // Hexagonal Super SUV dual pods (Urus / Purosangue / Cayenne / G63 style)
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.strokeRect(12, 12, w - 24, h - 24);

  // Left Speed & Drive Mode pod
  ctx.fillStyle = '#131a29';
  ctx.fillRect(22, 24, 158, 144);
  ctx.textAlign = 'left';
  ctx.fillStyle = accent;
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText('CORSA / SPORT+', 32, 46);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 54px Chakra Petch, sans-serif';
  ctx.fillText(String(Math.round(p.speedKmh)), 32, 108);
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('KM/H', 32, 144);

  // Center Gear + RPM analog-digital ring (plenty of clearance from side pods)
  drawAnalogDial(ctx, 256, 96, 56, rpmNorm, {
    ringColor: accent,
    faceColor: '#111622',
    tickColor: '#f8fafc',
    redlineStart: 0.82,
    needleColor: accent,
    label: `G${p.gear}`,
    subLabel: 'RPM',
    maxTickLabel: 8,
    stepCount: 8,
  });

  // Right SUV AWD Torque + Nitro panel
  ctx.fillStyle = '#131a29';
  ctx.fillRect(334, 24, 156, 144);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 12px monospace';
  ctx.fillText('AWD TORQUE', 346, 46);
  ctx.fillStyle = '#22c55e';
  ctx.fillText('F 35%  R 65%', 346, 68);
  ctx.fillStyle = p.nitroActive ? '#38bdf8' : '#f59e0b';
  ctx.fillText('NITRO BOOST', 346, 100);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(346, 110, 130, 16);
  ctx.fillStyle = p.nitroActive ? '#38bdf8' : accent;
  ctx.fillRect(346, 110, 130 * (p.nitro / 100), 16);
  ctx.fillStyle = '#e2e8f0';
  ctx.fillText(`${Math.round(p.nitro)}%`, 346, 148);
}

function drawTunerBoost(ctx: CanvasRenderingContext2D, w: number, h: number, p: ClusterTelemetry, rpmNorm: number, accent: string): void {
  ctx.fillStyle = '#070910';
  ctx.fillRect(0, 0, w, h);

  // Left: Oversized JDM Tachometer
  drawAnalogDial(ctx, 132, 98, 76, rpmNorm, {
    ringColor: '#ef4444',
    faceColor: '#0e131e',
    tickColor: '#f8fafc',
    redlineStart: 0.8,
    needleColor: '#ef4444',
    label: `GEAR ${p.gear}`,
    subLabel: 'x1000 RPM',
    maxTickLabel: 10,
    stepCount: 10,
  });

  // Center: Digital Speed + Shift Lamp
  const shiftFlash = rpmNorm > 0.88 && Math.floor(p.timeSec * 14) % 2 === 0;
  ctx.fillStyle = shiftFlash ? '#ef4444' : '#1e293b';
  ctx.beginPath();
  ctx.arc(270, 34, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 52px Chakra Petch, sans-serif';
  ctx.fillText(String(Math.round(p.speedKmh)), 270, 96);
  ctx.fillStyle = accent;
  ctx.font = 'bold 14px monospace';
  ctx.fillText('KM/H', 270, 128);
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 13px monospace';
  ctx.fillText(`NOS ${Math.round(p.nitro)}%`, 270, 158);

  // Right: Live Twin-Turbo Boost Gauge (BAR)
  const boostNorm = Math.min(1, rpmNorm * 0.85 + (p.nitroActive ? 0.25 : 0));
  drawAnalogDial(ctx, 408, 98, 66, boostNorm, {
    ringColor: '#38bdf8',
    faceColor: '#0e131e',
    tickColor: '#bae6fd',
    redlineStart: 0.82,
    needleColor: '#38bdf8',
    label: `${(boostNorm * 2.4).toFixed(1)} BAR`,
    subLabel: 'TWIN TURBO',
    maxTickLabel: 24,
    stepCount: 6,
  });
}

export function renderCockpitCluster(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  profile: CockpitProfile,
  telemetry: ClusterTelemetry,
): void {
  const rpmNorm = Math.max(0, Math.min(1, telemetry.rpm / Math.max(1, telemetry.maxRpm)));
  const theme: ClusterTheme = profile.clusterTheme;

  switch (theme) {
    case 'f1-oled':
      drawF1Oled(ctx, w, h, telemetry, rpmNorm);
      break;
    case 'motec-race':
      drawMotecRace(ctx, w, h, telemetry, rpmNorm, profile.dialAccentHex);
      break;
    case 'supercar-tach':
      drawSupercarTach(ctx, w, h, telemetry, rpmNorm, profile.dialAccentHex);
      break;
    case 'hypercar-digital':
      drawHypercarDigital(ctx, w, h, telemetry, rpmNorm, profile.dialAccentHex);
      break;
    case 'ev-futuristic':
      drawEvFuturistic(ctx, w, h, telemetry, rpmNorm);
      break;
    case 'gt-dual-analog':
      drawGtDualAnalog(ctx, w, h, telemetry, rpmNorm, profile.dialAccentHex);
      break;
    case 'luxury-chronometer':
      drawLuxuryChronometer(ctx, w, h, telemetry, rpmNorm);
      break;
    case 'suv-widescreen':
      drawSuvWidescreen(ctx, w, h, telemetry, rpmNorm, profile.dialAccentHex);
      break;
    case 'tuner-boost':
      drawTunerBoost(ctx, w, h, telemetry, rpmNorm, profile.dialAccentHex);
      break;
  }
}
