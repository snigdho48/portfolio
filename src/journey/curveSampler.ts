import { CatmullRomCurve3, Vector3 } from "three";

// The signal track is immutable until the viewport changes. Each span of
// a Catmull-Rom spline is a cubic. Four evaluations determine that exact
// polynomial, so the moving trail needn't rebuild its tangents per vertex.
// Use the same arc-length table as the camera, also in reverse.
export function makeCurveSampler(curve:CatmullRomCurve3) {
  const spans=curve.points.length-(curve.closed?0:1);
  const coefficients=new Float64Array(spans*12);
  const p0=new Vector3(), p1=new Vector3(), p2=new Vector3(), p3=new Vector3();
  for(let i=0;i<spans;i++){
    curve.getPoint(i/spans,p0);
    curve.getPoint((i+1/3)/spans,p1);
    curve.getPoint((i+2/3)/spans,p2);
    curve.getPoint((i+1)/spans,p3);
    for(let axis=0;axis<3;axis++){
      const a=p0.getComponent(axis), b=p1.getComponent(axis);
      const c=p2.getComponent(axis), d=p3.getComponent(axis);
      const k=12*i+4*axis;
      coefficients[k]=a;
      coefficients[k+1]=(-11*a+18*b-9*c+2*d)*.5;
      coefficients[k+2]=(2*a-5*b+4*c-d)*4.5;
      coefficients[k+3]=(-a+3*b-3*c+d)*4.5;
    }
  }
  const arc=curve.getLengths(), last=arc.length-1;
  let index=0;
  const component=(i:number,t:number)=>coefficients[i]+t*(coefficients[i+1]+t*(coefficients[i+2]+t*coefficients[i+3]));
  return (u:number,out:Vector3)=>{
    const distance=u*arc[last];
    // Successive ribbon vertices walk adjacent intervals most of the time.
    while(index>0 && arc[index]>distance)index--;
    while(index<last-1 && arc[index+1]<=distance)index++;
    const length=arc[index+1]-arc[index];
    const t=spans*((index+(length?(distance-arc[index])/length:0))/last);
    const span=Math.min(spans-1,Math.floor(t)), base=12*span, f=t-span;
    return out.set(component(base,f),component(base+4,f),component(base+8,f));
  };
}
