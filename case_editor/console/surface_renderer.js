// Rasterize the surface layer into one transparent image. A common depth
// buffer lets front faces hide rear markers even between visible vertices.
(function () {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  const vertexCache = new WeakMap();
  let pixels, depth, owners;

  function triangle(vertices, ia, ib, ic, wire, faces, outlineId, color, width, height, halfWidth) {
    const ax = vertices[ia], ay = vertices[ia+1], az = vertices[ia+2];
    const bx = vertices[ib], by = vertices[ib+1], bz = vertices[ib+2];
    const cx = vertices[ic], cy = vertices[ic+1], cz = vertices[ic+2];
    const abx = bx-ax, aby = by-ay, acx = cx-ax, acy = cy-ay;
    const area = abx*acy - aby*acx;
    if (!area) return;
    const xmin = Math.max(0, Math.ceil(Math.min(ax,bx,cx)-0.5));
    const xmax = Math.min(width-1, Math.floor(Math.max(ax,bx,cx)-0.5));
    const ymin = Math.max(0, Math.ceil(Math.min(ay,by,cy)-0.5));
    const ymax = Math.min(height-1, Math.floor(Math.max(ay,by,cy)-0.5));
    if (xmax < xmin || ymax < ymin) return;
    const edgeScale = halfWidth / Math.abs(area);
    const edgeU = wire && Math.hypot(acx,acy)*edgeScale;
    const edgeV = wire && Math.hypot(abx,aby)*edgeScale;
    const edgeW = wire && Math.hypot(cx-bx,cy-by)*edgeScale;
    for (let y=ymin; y<=ymax; y++) {
      for (let x=xmin; x<=xmax; x++) {
        const dx=x+.5-ax, dy=y+.5-ay;
        const u=(dx*acy-dy*acx)/area, v=(abx*dy-aby*dx)/area, w=1-u-v;
        if (Math.min(u,v,w)<-1e-12) continue;
        const z=az+u*(bz-az)+v*(cz-az), index=y*width+x;
        if (z>depth[index]) continue;
        depth[index]=z;
        const offset=index*4;
        if (outlineId) owners[index] = outlineId;
        if (wire || faces) {
          pixels.data[offset]=color[0]; pixels.data[offset+1]=color[1]; pixels.data[offset+2]=color[2];
          const edge = wire && (u<=edgeU || v<=edgeV || w<=edgeW);
          pixels.data[offset+3] = edge ? 236 : (faces ? 192 : 122);
        } else pixels.data[offset+3]=0;
      }
    }
  }

  // Neighbours from the same visible body include triangle seams. Only ink a
  // transition to the background or to a more distant body.
  function drawOutlines(width, height, selection, thickness) {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x, id = owners[i];
        if (!id) continue;
        const left = i - thickness, right = i + thickness;
        const top = i - thickness * width, bottom = i + thickness * width;
        if (!(x >= thickness && owners[left] !== id && depth[left] >= depth[i]) &&
            !(x + thickness < width && owners[right] !== id && depth[right] >= depth[i]) &&
            !(y >= thickness && owners[top] !== id && depth[top] >= depth[i]) &&
            !(y + thickness < height && owners[bottom] !== id && depth[bottom] >= depth[i])) continue;
        const selected = selection.has(id);
        const k = i * 4;
        pixels.data[k] = selected ? 112 : 19;
        pixels.data[k+1] = selected ? 55 : 58;
        pixels.data[k+2] = selected ? 32 : 84;
        pixels.data[k+3] = 255;
      }
    }
  }

  window.drawPicarSurface = function(target, rect, surface, bounds, view, selection, points, wire, faces, outlines) {
    if (!surface || !bounds || (!points && !wire && !faces && !outlines) || !rect.width || !rect.height) return;
    const ratio=outlines ? 2 : Math.min(window.devicePixelRatio || 1, 2);
    const width=Math.max(1,Math.round(rect.width*ratio)), height=Math.max(1,Math.round(rect.height*ratio));
    if (!pixels || width!==canvas.width || height!==canvas.height) {
      canvas.width=width; canvas.height=height;
      pixels=ctx.createImageData(width,height);
      depth=new Float64Array(width*height);
    } else pixels.data.fill(0);
    depth.fill(Infinity);
    if (outlines) {
      if (owners?.length === width * height) owners.fill(0);
      else owners = new Uint32Array(width * height);
    }
    const core=window.PicarViewportCore;
    const center=bounds.min.map((v,i)=>(v+bounds.max[i])/2);
    let {right,up,forward}=core.cameraBasis(view);
    let scale=.78*Math.min(rect.width,rect.height)/Math.max(bounds.span,1e-12)*view.zoom;
    if (core.isPlaneView(view.mode)) {
      const {u,v,d}=core.planeAxes(view.mode);
      right=[0,0,0]; up=[0,0,0]; forward=[0,0,0];
      right[u]=1; up[v]=1; forward[d]=d===1 ? 1 : -1;
      scale=.84*Math.min(rect.width/Math.max(bounds.max[u]-bounds.min[u],1e-12),
        rect.height/Math.max(bounds.max[v]-bounds.min[v],1e-12))*view.zoom;
    }
    const ox=rect.width/2+view.panX, oy=rect.height/2+view.panY;
    const bodies=surface.bodies.map((body,index)=>{
      let vertices=vertexCache.get(body);
      if (!vertices) { vertices=new Float64Array(body.points.length); vertexCache.set(body,vertices); }
      for (let j=0;j<vertices.length;j+=3) {
        const x=body.points[j]-center[0], y=body.points[j+1]-center[1], z=body.points[j+2]-center[2];
        vertices[j]=(ox+scale*(x*right[0]+y*right[1]+z*right[2]))*ratio;
        vertices[j+1]=(oy-scale*(x*up[0]+y*up[1]+z*up[2]))*ratio;
        vertices[j+2]=x*forward[0]+y*forward[1]+z*forward[2];
      }
      const selected=selection.has(index+1);
      return {body,vertices,selected,id:index+1,color:selected ? [159,77,43] : [14,95,149]};
    }).sort((a,b)=>Number(a.selected)-Number(b.selected));
    for (const {body,vertices,id,color} of bodies) {
      const indices=body.elems;
      for (let i=0;i<indices.length;i+=3) {
        triangle(vertices,3*indices[i],3*indices[i+1],3*indices[i+2],wire,faces,outlines && id,color,width,height,.45*ratio);
      }
    }
    if (outlines) drawOutlines(width, height, selection, Math.round(ratio));
    if (points) {
      const radius=1.1*ratio;
      for (const {vertices,color} of bodies) {
        for (let i=0;i<vertices.length;i+=3) {
          const px=vertices[i], py=vertices[i+1], z=vertices[i+2];
          const xmax=Math.min(width-1,Math.floor(px+radius-.5)), ymax=Math.min(height-1,Math.floor(py+radius-.5));
          for (let y=Math.max(0,Math.ceil(py-radius-.5));y<=ymax;y++) {
            for (let x=Math.max(0,Math.ceil(px-radius-.5));x<=xmax;x++) {
              const index=y*width+x;
              if (z>depth[index]+1e-10) continue;
              depth[index]=z;
              const k=index*4;
              pixels.data[k]=color[0]; pixels.data[k+1]=color[1]; pixels.data[k+2]=color[2]; pixels.data[k+3]=255;
            }
          }
        }
      }
    }
    ctx.putImageData(pixels,0,0);
    target.drawImage(canvas,0,0,rect.width,rect.height);
  };
})();
