// Both docking points are in normal document flow. Only their children
// animate. Measure once with the scroll track, then translate the snapshots
// using the same scroll position that drives the camera.
function anchor(selector:string){
  let documentTop=0;
  const point={
    rect:null as DOMRect|null,
    measure(track:HTMLElement,y:number){
      point.rect=track.querySelector(selector)?.getBoundingClientRect() ?? null;
      documentTop=(point.rect?.top ?? 0)+y;
    },
    scroll(y:number){
      if(point.rect)point.rect.y=documentTop-y;
    }
  };
  return point;
}

export const portraitAnchor=anchor("#about .portrait-orbit");
export const relayAnchor=anchor("#contact .relay-window");
export function measureScreenAnchors(track:HTMLElement){
  const y=window.scrollY;
  portraitAnchor.measure(track,y);
  relayAnchor.measure(track,y);
}
