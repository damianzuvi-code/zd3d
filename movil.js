/* Vista móvil privada: un único archivo de Drive, sin enlaces públicos. */
(()=>{
'use strict';
const name='ZD3D-movil.zd3d', magic='ZD3DM01\n', enc=new TextEncoder();
const ok=()=>localStorage.getItem('zd3d_unlocked')==='yes'&&new URLSearchParams(location.search).get('catalogo')!=='1';
const mime=/^image\/(jpeg|png|webp|avif|gif|heic|heif)$/;
async function pack(models,photos){
 const info={models,photos:[],date:new Date().toISOString()},parts=[];
 for(const p of photos){
  if(!p.blob?.size||!mime.test(p.blob.type))throw Error('Hay una foto sin formato compatible.');
  info.photos.push({product:p.product||'',name:p.name||'',fileId:p.fileId||'',size:p.blob.size,type:p.blob.type});
  parts.push(p.blob);
 }
 const b=enc.encode(JSON.stringify(info)),head=new Uint8Array(12);
 if(b.length>16777216)throw Error('Demasiadas fichas para la copia móvil.');
 head.set(enc.encode(magic));new DataView(head.buffer).setUint32(8,b.length,true);
 return new Blob([head,b,...parts],{type:'application/octet-stream'});
}
async function unpack(file){
 const invalid=()=>{throw Error('Copia incompleta o inválida. Elegí '+name+' desde Drive.');};
 if(file.size<12||await file.slice(0,8).text()!==magic)invalid();
 const len=new DataView(await file.slice(8,12).arrayBuffer()).getUint32(0,true);
 if(len>16777216||12+len>file.size)invalid();
 let pos=12+len;
 const info=JSON.parse(await file.slice(12,pos).text());
 if(!Array.isArray(info.photos)||!Array.isArray(info.models)||!Number.isFinite(Date.parse(info.date)))invalid();
 for(const m of info.models)if(!m||!['id','group','name','filename','printer','product'].every(k=>typeof m[k]==='string'))invalid();
 for(const p of info.photos){
  if(!p||!Number.isSafeInteger(p.size)||p.size<=0||p.size>file.size-pos||!mime.test(p.type)||!['name','product','fileId','type'].every(k=>typeof p[k]==='string'))invalid();
  p.blob=file.slice(pos,pos+p.size,p.type);pos+=p.size;
 }
 if(pos!==file.size)invalid();
 return info;
}
if(typeof module!=='undefined'&&module.exports){module.exports={pack,unpack};return;}
let saved,urls=[],writing=false,lastRoot,lastKey;
function message(s){document.querySelectorAll('.zd-mobile-status').forEach(n=>n.textContent=s);}
function clear(){urls.forEach(u=>URL.revokeObjectURL(u));urls=[];}
async function snapshot(root,manual=false){
 if(!ok()||writing)return;
 writing=true;
 try{
  const models=window.zdMobileModels(),photos=await window.zdMobilePhotos();
  if(!photos.length&&!models.length){if(manual)throw Error('Este navegador está vacío. Generá la copia en la PC donde ves las fotos.');return;}
  const key=JSON.stringify([models,photos.map(p=>[p.id,p.fileId,p.product,p.name,p.updated,p.created,p.blob.size])]);
  if(!manual&&root===lastRoot&&key===lastKey)return;
  const blob=await pack(models,photos);
  if(!ok())return;
  if(root){
   const h=await root.getFileHandle(name,{create:true});
   if(!manual&&(await h.getFile()).size){
    const old=await unpack(await h.getFile());
    if(old.photos.length>photos.length||old.models.length>models.length){message('Copia móvil con más contenido. Revisá antes de reemplazarla desde la PC.');return;}
   }
   if(manual&&(await h.getFile()).size&&!confirm('¿Actualizar la copia móvil de Drive con '+photos.length+' fotos y '+models.length+' fichas de esta PC?'))return;
   const w=await h.createWritable();
   try{await w.write(blob);await w.close();}catch(e){await w.abort().catch(()=>{});throw e;}
   if((await h.getFile()).size!==blob.size)throw Error('La copia de Drive quedó incompleta.');
   lastRoot=root;lastKey=key;
  }else{
   const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
  }
  message((root?'Copia en ZD3D-Sync':'Copia descargada. Guardala en tu Drive privado')+' · '+photos.length+' fotos · '+models.length+' fichas.');
 }finally{writing=false;}
}
window.zdMobileSync=async root=>{try{await snapshot(root);}catch(e){message('Copia móvil pendiente. '+e.message);}};
function show(info){
 if(!ok())return;
 saved=info;clear();
 let d=document.getElementById('zd-mobile-view');
 if(!d){
  d=document.createElement('dialog');d.id='zd-mobile-view';
  d.style.cssText='margin:auto;width:min(94vw,880px);max-height:90dvh;overflow:auto;background:var(--dark-card);color:var(--text);padding:16px;border:1px solid var(--border-blue);border-radius:14px';
  d.innerHTML='<div style="display:flex;justify-content:space-between;gap:10px;align-items:center"><h2>Galería móvil</h2><button class="btn btn-secondary btn-sm">Cerrar</button></div><p style="margin:10px 0"></p><input class="form-input" type="search" placeholder="Buscar producto o impresora" aria-label="Buscar en la copia"><div class="mobile-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(230px,100%),1fr));gap:12px;margin-top:14px"></div>';
  d.querySelector('button').onclick=()=>d.close();
  d.onclose=()=>{clear();d.querySelector('.mobile-grid').replaceChildren();};
  document.body.append(d);
 }
 const grid=d.querySelector('.mobile-grid'),input=d.querySelector('input');input.value='';
 d.querySelector('p').textContent=new Date(info.date).toLocaleString('es-AR')+' · '+info.photos.length+' fotos · '+info.models.length+' archivos · Solo lectura';
 const groups=new Map(),byId=new Map();
 function group(key,label){if(!groups.has(key))groups.set(key,{label,models:[],photos:[]});return groups.get(key);}
 for(const m of info.models){const g=group(m.group,m.name||m.product||m.filename);g.models.push(m);byId.set(m.id,g);byId.set(m.group,g);}
 for(const p of info.photos){const g=byId.get(p.fileId)||group('photo:'+p.product,p.product||'Sin producto');g.photos.push(p);}
 grid.replaceChildren();
 for(const g of groups.values()){
  const card=document.createElement('article');card.style.cssText='padding:12px;border:1px solid var(--border-blue);border-radius:10px;overflow-wrap:anywhere';
  const title=document.createElement('strong');title.textContent=g.label;card.append(title);
  const printers=new Set(g.models.map(m=>m.printer).filter(Boolean));
  for(const printer of printers){
   const image=window.zdPrinterPhoto?.(printer);
   if(image){const slot=document.createElement('div');slot.style.marginTop='8px';slot.innerHTML=image;card.append(slot);}
  }
  if(!g.photos.length&&g.models.length){
   const src=window.zdProductCatalogImage?.(g.models[0]);
   if(src){const img=document.createElement('img');img.alt=g.label;img.loading='lazy';img.referrerPolicy='no-referrer';img.style.cssText='width:100%;max-height:300px;object-fit:contain;display:block;margin:8px 0';img.onerror=()=>img.remove();img.src=src;card.append(img);}
  }
  for(const p of g.photos){
   const a=document.createElement('a'),img=document.createElement('img');a.href=URL.createObjectURL(p.blob);urls.push(a.href);a.target='_blank';a.rel='noopener';img.src=a.href;img.alt=p.name;img.loading='lazy';img.style.cssText='width:100%;max-height:380px;object-fit:contain;display:block;margin:8px 0';a.append(img);card.append(a);
  }
  for(const m of g.models){const line=document.createElement('p');line.textContent=[m.printer,m.filename].filter(Boolean).join(' · ');line.style.fontSize='13px';card.append(line);}
  card.dataset.search=[card.textContent,...g.photos.map(p=>p.product+' '+p.name),...g.models.map(m=>m.product)].join(' ').toLowerCase();grid.append(card);
 }
 input.oninput=()=>{for(const c of grid.children)c.hidden=!c.dataset.search.includes(input.value.toLowerCase().trim());};
 if(!d.open)d.showModal();
}
window.zdMobilePanel=sec=>{
 if(!sec||sec.querySelector('.zd-mobile-panel')||!ok())return;
 const box=document.createElement('div');box.className='zd-mobile-panel';
 box.style.cssText='padding:12px;margin:12px 0;border:1px solid var(--border-blue);border-radius:10px';
 box.innerHTML='<style>.zd-mobile-panel [hidden],#zd-mobile-view [hidden]{display:none!important}</style><strong>Fotos y modelos en el celu</strong><p style="font-size:13px;margin:8px 0">En la PC con las fotos, sincronizá Drive o descargá la copia y guardala en Drive privado. En el celu abrí ZD3D-movil.zd3d desde ZD3D-Sync. Volvé a elegir el archivo para ver cambios.</p><div style="display:flex;flex-wrap:wrap;gap:8px"><button type="button" class="btn btn-primary btn-sm">Abrir copia del celu</button><button type="button" class="btn btn-secondary btn-sm">Descargar copia</button><button type="button" class="btn btn-secondary btn-sm" hidden>Ver copia abierta</button><input type="file" hidden></div><p class="zd-mobile-status" role="status" style="font-size:12px;margin-top:6px;color:var(--silver)"></p>';
 const [open,save,again]=box.querySelectorAll('button'),file=box.querySelector('input');
 again.hidden=!saved;again.onclick=()=>show(saved);
 open.onclick=()=>file.click();file.onchange=async()=>{try{if(!file.files[0])return;const info=await unpack(file.files[0]);show(info);document.querySelectorAll('.zd-mobile-panel button:nth-child(3)').forEach(b=>b.hidden=false);message('Copia abierta. Los originales de este dispositivo siguen intactos.');}catch(e){message(e.message);}finally{file.value='';}};
 save.onclick=async()=>{try{await snapshot(null,true);}catch(e){message(e.message);}};
 sec.querySelector('.page-title')?.after(box);
};
})();