// Simple canvas signature (touch + mouse)
export function makeSignature(canvas){
  const ctx = canvas.getContext('2d');
  let drawing = false;
  let last = null;

  function pos(e){
    if(e.touches && e.touches[0]){
      const rect = canvas.getBoundingClientRect();
      return { x: e.touches[0].clientX - rect.left, y: e.touches[0].clientY - rect.top };
    } else {
      const rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }
  }

  function begin(e){ drawing = true; last = pos(e); e.preventDefault(); }
  function end(){ drawing = false; last = null; }
  function move(e){
    if(!drawing) return;
    const p = pos(e);
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last = p;
    e.preventDefault();
  }

  canvas.addEventListener('mousedown', begin);
  canvas.addEventListener('mouseup', end);
  canvas.addEventListener('mouseleave', end);
  canvas.addEventListener('mousemove', move);
  canvas.addEventListener('touchstart', begin, {passive:false});
  canvas.addEventListener('touchend', end);
  canvas.addEventListener('touchcancel', end);
  canvas.addEventListener('touchmove', move, {passive:false});

  function clear(){ ctx.clearRect(0,0,canvas.width, canvas.height); }
  function data(){ return canvas.toDataURL('image/png'); }
  return { clear, data };
}
