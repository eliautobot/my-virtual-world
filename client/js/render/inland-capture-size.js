// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Match the actual scene target, not an upscaled display canvas. Rotating a
// phone must not turn the 960px long-axis budget into a 640px height ceiling.
export function inlandCaptureSize(width,height,quality='high'){
 const w=Math.max(2,Math.floor(width)),h=Math.max(2,Math.floor(height)),portrait=h>w,scale=quality==='high'?.75:quality==='medium'?.6:.4;
 const ratio=Math.min(scale,(portrait?640:960)/w,(portrait?960:640)/h);
 return{width:Math.max(2,Math.floor(w*ratio)),height:Math.max(2,Math.floor(h*ratio))};
}
