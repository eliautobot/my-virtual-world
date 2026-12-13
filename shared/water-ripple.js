// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Bounded local gravity-wave response to moving hulls/impacts. Not a volumetric fluid solver. CPU state is also the
// craft-query source, so no extra readback delay or float-render-target requirement is introduced on phones.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const rippleFade = (a, b, x) => { const t=clamp((x-a)/(b-a),0,1); return t*t*(3-2*t); };
export class RippleField {
  constructor({n=96, size=48, speed=4.5, damping=.55}={}) {
    if(!Number.isInteger(n)||n<16||n>128||!Number.isFinite(size)||size<=0||!Number.isFinite(speed)||speed<=0||!Number.isFinite(damping)||damping<0) throw new RangeError('Invalid ripple field budget');
    this.n=n; this.size=size; this.cell=size/n; this.speed=speed; this.damping=damping;
    this.h=new Float32Array(n*n); this.v=new Float32Array(n*n); this.next=new Float32Array(n*n);
    this.vDecay=new Float64Array(9);this.hDecay=new Float64Array(9);
    this.gx=new Float64Array(n);this.gz=new Float64Array(n);this.rx=new Float64Array(n);this.rz=new Float64Array(n);
    this.x0=-size/2; this.z0=-size/2; this.peak=0; this.steps=0;
  }
  clear() { this.h.fill(0); this.v.fill(0); this.next.fill(0); this.peak=0; }
  /** Integer-cell reprojection preserves existing waves in world coordinates when the view moves. */
  centre(x,z) {
    if(!Number.isFinite(x+z)) return;
    const snap=this.cell*8, x0=Math.round((x-this.size/2)/snap)*snap, z0=Math.round((z-this.size/2)/snap)*snap;
    const dx=Math.round((x0-this.x0)/this.cell), dz=Math.round((z0-this.z0)/this.cell), n=this.n;
    if(!dx&&!dz)return;
    this.x0=x0;this.z0=z0;
    if(Math.abs(dx)>=n||Math.abs(dz)>=n){this.clear();return;}
    const shift=source=>{
      this.next.fill(0);
      for(let j=0;j<n;j++)for(let i=0;i<n;i++){
        const x=i+dx,z=j+dz;if(x>=0&&x<n&&z>=0&&z<n)this.next[j*n+i]=source[z*n+x];
      }
      const result=this.next;this.next=source;return result;
    };
    this.h=shift(this.h);this.v=shift(this.v);
  }
  /** Zero-net-volume impulse. A depression and surrounding ridge exchange water rather than adding it. */
  impulse(x,z,radius,velocity) {
    if(!Number.isFinite(x+z+radius+velocity)||radius<=0||!velocity)return false;
    const n=this.n,cell=this.cell;
    if(x<this.x0||z<this.z0||x>=this.x0+this.size||z>=this.z0+this.size)return false;
    // Geometry resolves metre-scale pressure waves; finer spray ripples remain in the existing detail shader.
    radius=clamp(radius,Math.max(1,cell*1.6),6);velocity=clamp(velocity,-3,3);
    const loX=Math.max(1,Math.floor((x-3*radius-this.x0)/cell)), hiX=Math.min(n-2,Math.ceil((x+3*radius-this.x0)/cell));
    const loZ=Math.max(1,Math.floor((z-3*radius-this.z0)/cell)), hiZ=Math.min(n-2,Math.ceil((z+3*radius-this.z0)/cell));
    // Separable Gaussian: evaluate exponentials once per row/column, not twice per affected cell.
    for(let i=loX;i<=hiX;i++){this.rx[i]=((this.x0+(i+.5)*cell-x)/radius)**2;this.gx[i]=Math.exp(-this.rx[i]);}
    for(let j=loZ;j<=hiZ;j++){this.rz[j]=((this.z0+(j+.5)*cell-z)/radius)**2;this.gz[j]=Math.exp(-this.rz[j]);}
    const weight=(i,j)=>(1-this.rx[i]-this.rz[j])*this.gx[i]*this.gz[j];
    let sum=0,count=0;
    for(let j=loZ;j<=hiZ;j++)for(let i=loX;i<=hiX;i++){sum+=weight(i,j);count++;}
    if(!count)return false;
    const mean=sum/count;
    for(let j=loZ;j<=hiZ;j++)for(let i=loX;i<=hiX;i++)this.v[j*n+i]+=velocity*(weight(i,j)-mean);
    this.peak=Math.max(this.peak,Math.abs(velocity)*.1);return true;
  }
  _at(array,x,z) {
    const n=this.n;
    if(x<0||z<0||x>n-1||z>n-1)return 0;
    const i=Math.min(n-2,Math.floor(x)),j=Math.min(n-2,Math.floor(z)),a=x-i,b=z-j,o=j*n+i;
    return (array[o]*(1-a)+array[o+1]*a)*(1-b)+(array[o+n]*(1-a)+array[o+n+1]*a)*b;
  }
  /** Current transports the disturbance too; supplied by the river's actual flow coordinates. */
  advect(vx,vz,dt) {
    if(!Number.isFinite(vx+vz)||Math.abs(vx)+Math.abs(vz)<.01)return;
    const dx=clamp(vx,-12,12)*dt/this.cell,dz=clamp(vz,-12,12)*dt/this.cell,n=this.n;
    const move=source=>{
      for(let j=0;j<n;j++)for(let i=0;i<n;i++)this.next[j*n+i]=this._at(source,i-dx,j-dz);
      const result=this.next;this.next=source;return result;
    };
    this.h=move(this.h);this.v=move(this.v);
  }
  step(elapsed,flow=null) {
    if(!Number.isFinite(elapsed)||elapsed<=0||!this.peak){this.steps=0;return;}
    const dt=Math.min(elapsed,.1), maxDt=.45*this.cell/(this.speed*Math.SQRT2);
    const steps=Math.min(8,Math.max(1,Math.ceil(dt/maxDt))),hdt=Math.min(dt/steps,maxDt),n=this.n;
    this.steps=steps;this.advect(flow?.x||0,flow?.z||0,hdt*steps);
    const k=this.speed*this.speed/(this.cell*this.cell);
    for(let edge=0;edge<=8;edge++){const sponge=4*(1-edge/8)**2;this.vDecay[edge]=Math.exp(-(this.damping+sponge)*hdt);this.hDecay[edge]=Math.exp(-sponge*hdt);}
    let peak=0;
    for(let s=0;s<steps;s++){
      peak=0;this.next.fill(0);
      for(let j=1;j<n-1;j++)for(let i=1;i<n-1;i++){
        const o=j*n+i,h=this.h[o],lap=this.h[o-1]+this.h[o+1]+this.h[o-n]+this.h[o+n]-4*h;
        const border=Math.min(8,i,j,n-1-i,n-1-j);
        const v=(this.v[o]+k*lap*hdt)*this.vDecay[border];
        // Safety bounds are outside ordinary operating amplitudes; prevent bad external inputs exploding a frame.
        this.v[o]=clamp(v,-4,4);this.next[o]=clamp((h+this.v[o]*hdt)*this.hDecay[border],-.7,.7);
        peak=Math.max(peak,Math.abs(this.next[o]),Math.abs(this.v[o])*.05);
      }
      const previous=this.h;this.h=this.next;this.next=previous;
    }
    this.peak=peak;if(peak<.00008)this.clear();
  }
  sample(x,z) {
    const u=(x-this.x0)/this.size,v=(z-this.z0)/this.size;
    if(u<=0||v<=0||u>=1||v>=1)return 0;
    const edge=rippleFade(.02,.1,Math.min(u,v,1-u,1-v));
    return this._at(this.h,u*this.n-.5,v*this.n-.5)*edge;
  }
}
