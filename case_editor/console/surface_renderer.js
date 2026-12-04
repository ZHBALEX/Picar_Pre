// Rasterize the surface layer into one transparent image. A common depth
// buffer lets front faces hide rear markers even between visible vertices.
(function () {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  const vertexCache = new WeakMap();
  let pixels, depth, owners;

  const palette = window.PicarBodyPalette = Object.freeze({purple: "#634d92", blue: "#20689c"});
  const colors = Object.fromEntries(Object.entries(palette).map(([name, hex]) =>
    [name, hex.slice(1).match(/../g).map(pair => parseInt(pair, 16))]));

  function triangle(vertices, ia, ib, ic, wire, faces, outlineId, color, width, height, halfWidth, depthScale) {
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
    let [red, green, blue] = color;
    if (faces) {
      // Convert depth to screen-pixel units before lighting. Orient each
      // normal toward the viewer so reversed element winding shades identically.
      const abz = (bz - az) * depthScale, acz = (cz - az) * depthScale;
      const nx = aby * acz - abz * acy, ny = abz * acx - abx * acz;
      const light = Math.sign(area) * (0.4 * nx + 0.6 * ny + 0.69 * area) / Math.hypot(nx, ny, area);
      const tint = 0.42 * Math.max(0, light);
      red += (255 - red) * tint;
      green += (255 - green) * tint;
      blue += (255 - blue) * tint;
    }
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
          const edge = wire && (u<=edgeU || v<=edgeV || w<=edgeW);
          pixels.data[offset] = edge ? color[0] : red;
          pixels.data[offset+1] = edge ? color[1] : green;
          pixels.data[offset+2] = edge ? color[2] : blue;
          pixels.data[offset+3] = edge ? 236 : (faces ? 192 : 122);
        } else pixels.data[offset+3]=0;
      }
    }
  }

  // Neighbours from the same visible body include triangle seams. Only ink a
  // transition to the background or to a more distant body.
  function drawOutlines(width, height, inks, thickness) {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x, id = owners[i];
        if (!id || !inks[id]) continue;
        const left = i - thickness, right = i + thickness;
        const top = i - thickness * width, bottom = i + thickness * width;
        if (!(x >= thickness && owners[left] !== id && depth[left] >= depth[i]) &&
            !(x + thickness < width && owners[right] !== id && depth[right] >= depth[i]) &&
            !(y >= thickness && owners[top] !== id && depth[top] >= depth[i]) &&
            !(y + thickness < height && owners[bottom] !== id && depth[bottom] >= depth[i])) continue;
        const k = i * 4;
        pixels.data[k] = inks[id][0];
        pixels.data[k+1] = inks[id][1];
        pixels.data[k+2] = inks[id][2];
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
    const needsInk = outlines || selection?.size > 0;
    if (needsInk) {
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
    const inks = [];
    const bodies=surface.bodies.map((body,index)=>{
      let vertices=vertexCache.get(body);
      if (!vertices) { vertices=new Float64Array(body.points.length); vertexCache.set(body,vertices); }
      for (let j=0;j<vertices.length;j+=3) {
        const x=body.points[j]-center[0], y=body.points[j+1]-center[1], z=body.points[j+2]-center[2];
        vertices[j]=(ox+scale*(x*right[0]+y*right[1]+z*right[2]))*ratio;
        vertices[j+1]=(oy-scale*(x*up[0]+y*up[1]+z*up[2]))*ratio;
        vertices[j+2]=x*forward[0]+y*forward[1]+z*forward[2];
      }
      const selected=selection?.has(index+1) || false;
      const color = colors[body.plotColor] || colors.purple;
      if (outlines || selected) inks[index+1] = color.map(channel => channel * (selected ? 0.37 : 0.59));
      return {body,vertices,selected,id:index+1,color};
    }).sort((a,b)=>Number(a.selected)-Number(b.selected));
    for (const {body,vertices,id,color} of bodies) {
      const indices=body.elems;
      for (let i=0;i<indices.length;i+=3) {
        triangle(vertices,3*indices[i],3*indices[i+1],3*indices[i+2],wire,faces,needsInk && id,color,width,height,.45*ratio,scale*ratio);
      }
    }
    if (needsInk) drawOutlines(width, height, inks, Math.round(ratio));
    if (points) {
      const radius=(faces ? 0.65 : 1.1)*ratio;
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
