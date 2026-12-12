import { FREE, REST, type World } from "./kernel.ts";

export const legends = {
  flow: "Mint grains carry current. Gold shows a pulse moving along a green trail. Blue is its fading wake.",
  matter: "Only matter is visible. Mint grains conduct and grey grains drift freely. Each dot is one unit.",
  front: "Gold marks new firings. Amber fades during recovery. Blue shows stored charge.",
  trail: "Brighter green means a stronger trail. Conductors can turn towards it.",
  wake: "Brighter blue means a stronger electrical wake. Conductors can turn away from it.",
  traits: "Warmer grains sense farther ahead. Brighter grains avoid the wake more strongly. Grey grains are free.",
};
export type View = keyof typeof legends;
export type Box = { x: number; y: number; span: number };
const colours = Array.from({ length: 16 }, (_, g) => {
  const v = 0.6 + (g >> 2)*0.13;
  return "rgb(" + (60+(g&3)*64)*v + " " + (232-(g&3)*15)*v + " " + (255-(g&3)*70)*v + ")";
});

export function renderer(canvas: HTMLCanvasElement, side: number) {
  const ctx = canvas.getContext("2d")!;
  const layer = document.createElement("canvas");
  layer.width = layer.height = side;
  const field = layer.getContext("2d")!;
  const image = field.createImageData(side, side);
  const pixels = image.data;
  return (w: World, view: View, box: Box, probe: number) => {
    const size = canvas.width, scale = size / box.span;
    let fires = 0;
    for (let i = 0; i < w.mass.length; i++) {
      if (w.pulse[i] === REST) fires++;
      const t = Math.min(1, Math.sqrt(w.trail[i]/1900));
      const a = Math.min(1, Math.sqrt(w.wake[i]/2200));
      const front = w.pulse[i]/REST;
      const hot = front*front*front;
      let r = 5, g = 16, b = 24;
      switch (view) {
        case "flow":
          r += 14*t + 282*hot + 22*a;
          g += 147*t + 141*hot + 24*a;
          b += 100*t + 87*a - 22*hot;
          break;
        case "front":
          r += 296*hot; g += 198*hot + w.charge[i]*0.14; b += 34*hot + w.charge[i]*0.39;
          break;
        case "trail":
          r += t*t*130; g += t*214; b += t*145;
          break;
        case "wake":
          r += 85*a*a; g += a*135; b += a*225;
          break;
      }
      pixels[4*i] = r; pixels[4*i+1] = g; pixels[4*i+2] = b; pixels[4*i+3] = 255;
    }
    field.putImageData(image,0,0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(layer,box.x,box.y,box.span,box.span,0,0,size,size);
    if (view === "flow" || view === "matter" || view === "traits") {
      // Draw exact subcell positions over the field, with no visual trails.
      const width = Math.max(2, scale * (view === "flow" ? 0.36 : 0.5));
      for (let p = 0; p < w.x.length; p++) {
        const x = (w.x[p]/64 - box.x)*scale, y = (w.y[p]/64 - box.y)*scale;
        if (x < 0 || x >= size || y < 0 || y >= size) continue;
        const g = w.rule[p];
        ctx.fillStyle = g === FREE ? (view === "flow" ? "#809499" : "#afb6be")
          : view === "traits" ? colours[g]
          : view === "flow" && w.pulse[w.site[p]] > 16 ? "#fff1a0" : "#a6ffe1";
        ctx.fillRect(Math.round(x-width/2),Math.round(y-width/2),width,width);
      }
    }
    const x = (probe % side + 0.5 - box.x)*scale, y = (Math.floor(probe/side) + 0.5 - box.y)*scale;
    const r = Math.max(9, scale*0.66);
    ctx.beginPath();
    ctx.arc(x,y,r,0,2*Math.PI);
    ctx.lineWidth = 5; ctx.strokeStyle = "#0b171c"; ctx.stroke();
    ctx.lineWidth = 2.5; ctx.strokeStyle = "#f9f7e6"; ctx.stroke();
    return fires;
  };
}

export function drawMap(canvas: HTMLCanvasElement, bins: Float64Array, max: number) {
  const ctx = canvas.getContext("2d")!;
  const n = Math.sqrt(bins.length), scale = canvas.width/n;
  ctx.fillStyle = "#09171c";
  ctx.fillRect(0,0,canvas.width,canvas.height);
  for (let i = 0; i < bins.length; i++) {
    const k = Math.sqrt(bins[i]/max);
    ctx.fillStyle = "rgb(" + (8+122*k) + " " + (28+219*k) + " " + (36+146*k) + ")";
    ctx.fillRect((i%n)*scale,Math.floor(i/n)*scale,scale-1,scale-1);
  }
}
