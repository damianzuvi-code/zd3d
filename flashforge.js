/* ZD3D - conversor local independiente. Perfiles: ver ff-profiles/NOTICE.md.
 * No ejecuta G-code ni transmite proyectos. ZIP32 (store/deflate). */
(function(root){
'use strict';
const UTF=new TextEncoder(), DEC=new TextDecoder('utf-8',{fatal:true});
const LIMIT=600*1024*1024, CFG='Metadata/project_settings.config', MODEL='3D/3dmodel.model', META='Metadata/model_settings.config';
const crcTable=Uint32Array.from({length:256},(_,i)=>{let x=i;for(let k=0;k<8;k++)x=(x>>>1)^((x&1)?0xedb88320:0);return x;});
function crc(b){let x=0xffffffff;for(const y of b)x=(x>>>8)^crcTable[(x^y)&255];return (x^0xffffffff)>>>0;}
function fail(s){throw new Error(s);}
const view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
async function bytes(blob){return new Uint8Array(await blob.arrayBuffer());}
async function openZip(file){
 if(file.size>LIMIT)fail('Proyecto demasiado grande (máximo 600 MB).');
 const tail=await bytes(file.slice(Math.max(0,file.size-65557))),v=view(tail);let end=-1;
 for(let i=tail.length-22;i>=0;i--)if(v.getUint32(i,true)===0x06054b50&&i+22+v.getUint16(i+20,true)===tail.length){end=i;break;}
 if(end<0||v.getUint16(end+4,true)||v.getUint16(end+6,true))fail('ZIP inválido o dividido.');
 const count=v.getUint16(end+10,true), len=v.getUint32(end+12,true),off=v.getUint32(end+16,true);
 if(count===65535||len>32*1024*1024||off+len>file.size)fail('ZIP64 o índice no compatible.');
 const central=await bytes(file.slice(off,off+len)),d=view(central),map=new Map();let p=0,total=0;
 for(let i=0;i<count;i++){
  if(p+46>len||d.getUint32(p,true)!==0x02014b50)fail('Índice ZIP dañado.');
  const flags=d.getUint16(p+8,true),method=d.getUint16(p+10,true),sum=d.getUint32(p+16,true),size=d.getUint32(p+20,true),raw=d.getUint32(p+24,true),n=d.getUint16(p+28,true),ex=d.getUint16(p+30,true),comment=d.getUint16(p+32,true),at=d.getUint32(p+42,true);
  if(p+46+n+ex+comment>len||flags&1||![0,8].includes(method)||raw>LIMIT||size>LIMIT)fail('Entrada ZIP no compatible.');
  const name=DEC.decode(central.subarray(p+46,p+46+n));p+=46+n+ex+comment;
  if(!name||name.startsWith('/')||name.includes('\\')||name.split('/').includes('..')||map.has(name))fail('Ruta ZIP inválida.');
  if(name.endsWith('/'))continue;
  total+=raw;if(total>LIMIT)fail('Proyecto expandido demasiado grande.');
  const local=view(await bytes(file.slice(at,at+30)));if(local.byteLength!==30||local.getUint32(0,true)!==0x04034b50)fail('Cabecera ZIP inválida.');
  const start=at+30+local.getUint16(26,true)+local.getUint16(28,true);if(start+size>off)fail('Entrada ZIP fuera de rango.');
  map.set(name,{name,method,crc:sum,raw,data:file.slice(start,start+size)});
 }
 return map;
}
async function read(e){if(!e)fail('Falta una entrada obligatoria del proyecto.');let b;if(e.method===0)b=await bytes(e.data);else{const reader=e.data.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();const chunks=[];let n=0;try{while(true){const r=await reader.read();if(r.done)break;n+=r.value.length;if(n>e.raw)fail('Tamaño ZIP inconsistente.');chunks.push(r.value);}}finally{await reader.cancel().catch(()=>{});}b=new Uint8Array(n);let pos=0;for(const c of chunks){b.set(c,pos);pos+=c.length;}}if(b.length!==e.raw||crc(b)!==e.crc)fail('CRC incorrecto: '+e.name);return DEC.decode(b);}
async function entry(name,s){const b=UTF.encode(s), data=await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream('deflate-raw'))).blob();return {name,method:8,crc:crc(b),raw:b.length,data};}
function pack(map){
 const parts=[],cent=[];let offset=0,clen=0;
 for(const e of map.values()){
  const name=UTF.encode(e.name),l=new Uint8Array(30+name.length),c=new Uint8Array(46+name.length),x=view(l),y=view(c);
  x.setUint32(0,0x04034b50,true);x.setUint16(4,20,true);x.setUint16(6,0x800,true);x.setUint16(8,e.method,true);x.setUint32(14,e.crc,true);x.setUint32(18,e.data.size,true);x.setUint32(22,e.raw,true);x.setUint16(26,name.length,true);l.set(name,30);
  y.setUint32(0,0x02014b50,true);y.setUint16(4,20,true);y.setUint16(6,20,true);y.setUint16(8,0x800,true);y.setUint16(10,e.method,true);y.setUint32(16,e.crc,true);y.setUint32(20,e.data.size,true);y.setUint32(24,e.raw,true);y.setUint16(28,name.length,true);y.setUint32(42,offset,true);c.set(name,46);
  parts.push(l,e.data);cent.push(c);offset+=l.length+e.data.size;clen+=c.length;
 }
 if(map.size>=65535||offset+clen>0xffffffff)fail('Salida demasiado grande.');
 const e=new Uint8Array(22),v=view(e);v.setUint32(0,0x06054b50,true);v.setUint16(8,map.size,true);v.setUint16(10,map.size,true);v.setUint32(12,clen,true);v.setUint32(16,offset,true);
 return new Blob([...parts,...cent,e],{type:'model/3mf'});
}
const quality=/^(layer_height|initial_layer_print_height|wall_loops|wall_generator|wall_infill_order|top_shell_(layers|thickness)|bottom_shell_(layers|thickness)|top_surface_pattern|bottom_surface_pattern|sparse_infill_(density|pattern|line_width)|infill_direction|infill_wall_overlap|infill_combination|infill_anchor(?:_max)?|enable_support|support_(?!filament|interface_filament|speed|interface_speed|line_width|air_filtration|chamber_temp_control|multi_bed_types)[a-z_]+|tree_support_[a-z_]+|raft_layers|brim_(type|width|object_gap)|skirt_(loops|distance|height)|seam_position|detect_thin_wall|detect_overhang_wall|ironing_(type|pattern|spacing|flow)|elefant_foot_compensation|xy_(hole|contour)_compensation|ensure_vertical_shell_thickness|independent_support_layer_height)$/;
const sameType=(a,b)=>typeof a===typeof b&&Array.isArray(a)===Array.isArray(b);
const attr=(s,k)=>s.match(new RegExp('(?:^|\\s)'+k+'=["\']([^"\']*)["\']'))?.[1];
function bounds(config){const a=config.printable_area;if(!Array.isArray(a)||a.length<3)fail('No se conoce el área de impresión original.');const p=a.map(s=>String(s).split('x').map(Number));if(p.some(q=>q.length!==2||q.some(v=>!Number.isFinite(v))))fail('Área de impresión original inválida.');const x=p.map(q=>q[0]),y=p.map(q=>q[1]),minX=Math.min(...x),maxX=Math.max(...x),minY=Math.min(...y),maxY=Math.max(...y);if(maxX<=minX||maxY<=minY)fail('Cama original inválida.');return {x:(maxX+minX)/2,y:(maxY+minY)/2,w:maxX-minX,h:maxY-minY};}
function relocate(xml,source,target,warnings){
 const a=bounds(source),b=bounds(target);let n=0;
 const result=xml.replace(/<build\b[^>]*>[\s\S]*?<\/build>/,build=>build.replace(/<item\b[^>]*>/g,tag=>{
   const t=attr(tag,'transform');if(!t)fail('Instancia sin transformación explícita.');const v=t.trim().split(/\s+/).map(Number);if(v.length!==12||v.some(x=>!Number.isFinite(x)))fail('Transformación inválida.');
   // Orca/Bambu distribuyen las camas virtuales con separación del 20%.
   const gx=Math.round((v[9]-a.x)/(a.w*1.2)),gy=Math.round((v[10]-a.y)/(a.h*1.2));
   v[9]+=b.x-a.x+gx*(b.w-a.w)*1.2;v[10]+=b.y-a.y+gy*(b.h-a.h)*1.2;n++;
   return tag.replace(/(\btransform=["'])[^"']*(["'])/,(_,p,q)=>p+v.join(' ')+q);
 }));
 if(!n)fail('No hay instancias imprimibles en el proyecto.');
 warnings.push('Revisá cada cama: se adapta el origen y la separación entre camas virtuales; no se escala ni gira ninguna pieza. No se garantiza que toda la malla entre en 220 × 220 × 220 mm.');
 return {xml:result,count:n};
}
function makeConfig(src,profiles,nozzle,warnings){
 const machine=profiles.machine, base=profiles.template.config;
 const range=[Number(machine.min_layer_height?.[0]),Number(machine.max_layer_height?.[0])];
 const height=Number(src.layer_height);const processes=profiles.processes.slice().sort((a,b)=>Math.abs(Number(a.layerHeight)-height)-Math.abs(Number(b.layerHeight)-height));
 const process=Number.isFinite(height)&&height>0?processes[0]:profiles.processes[0];
 const material=String(src.filament_type?.[0]||'PLA').toUpperCase(),name=machine.printer_model+' '+nozzle+' Nozzle';
 const compatible=profiles.filaments.filter(f=>String(f.type).toUpperCase()===material && f.name.includes('Generic')&&f.config.compatible_printers?.includes(name));
 const filament=compatible.find(f=>f.name.startsWith('Flashforge Generic '+material+' @')||f.name==='Flashforge Generic '+material)||compatible[0];
 if(!filament)fail('No hay perfil Flashforge compatible con el primer material: '+material+'. Seleccioná un perfil compatible en el slicer antes de volver a intentar.');
 const c={...base,...process.config,...machine,...filament.config};
 c.printer_settings_id=name;c.print_settings_id=process.name;c.filament_settings_id=[filament.name];c.filament_ids=[filament.config.filament_id||'FFG01'];c.default_filament_profile=[filament.name];c.inherits_group=['','',''];c.filament_colour=[src.filament_colour?.[0]||'#FFFFFF'];c.nozzle_diameter=[nozzle];c.post_process='';c.enable_prime_tower='0';c.support_filament='0';c.support_interface_filament='0'; c.filament_map_mode='Auto For Flush';
 const kept=[],changed=[];
 for(const [k,v] of Object.entries(src)){if(!quality.test(k)||!Object.hasOwn(c,k)||!sameType(c[k],v)||Array.isArray(v)||k==='sparse_infill_line_width')continue;
  if((k==='layer_height'||k==='initial_layer_print_height')&&(!Number.isFinite(Number(v))||Number(v)<range[0]||Number(v)>range[1])){warnings.push(k+': '+v+' no compatible con boquilla '+nozzle+'; se usa '+c[k]);continue;}
  if(typeof v==='string'&&v.length<150){if(c[k]!==v)changed.push(k);c[k]=v;kept.push(k);}
 }
 c.different_settings_to_system=[changed.join(';'),'',''];c.compatible_printers=[name];c.print_compatible_printers=[name];c.compatible_printers_condition='';
 return {config:c,kept,material:filament.name};
}
async function loadProfiles(nozzle){const get=async p=>{const r=await fetch('./ff-profiles/'+p);if(!r.ok)fail('No se pudo cargar el perfil Flashforge.');return r.json();};const [template,machine,processes,filaments]=await Promise.all([get('template.json'),get('machine-'+nozzle+'.json'),get('process-'+nozzle+'.json'),get('filaments.json')]);return {template,machine,processes,filaments};}
async function convert(file,nozzle,opts={}){
 if(!['0.25','0.4','0.6','0.8'].includes(nozzle))fail('Boquilla no compatible.');
 if(!/\.3mf$/i.test(file.name)||/\.gcode\.3mf$/i.test(file.name))fail('Elegí un proyecto 3MF editable, no G-code.');
 const map=await openZip(file),src=JSON.parse(await read(map.get(CFG))),model=await read(map.get(MODEL)),metadata=await read(map.get(META));
 if(!src.printer_model||!/<metadata\s+name=["']Application["']/.test(model)||!/<model\b[^>]*\bunit=["']millimeter["']/.test(model)||!/<config\b/.test(metadata))fail('Solo se admiten proyectos editables Orca/Bambu/Snapmaker en milímetros.');
 const profiles=opts.profiles||await loadProfiles(nozzle),warnings=[],slots=Math.max(src.filament_colour?.length||1,src.filament_settings_id?.length||1);
 if(slots>1&&!opts.mergeColors)fail('El proyecto tiene '+slots+' filamentos. La 5M Pro tiene un extrusor: habilitá la conversión monocolor explícitamente.');
 if(slots>1)warnings.push('Se asignan todos los objetos y soportes a un solo filamento. No se preserva la impresión multicolor ni materiales de soporte distintos.');
 const built=makeConfig(src,profiles,nozzle,warnings),moved=relocate(model,src,built.config,warnings);
 let xml=moved.xml.replace(/(<metadata\s+name=["']Application["'][^>]*>)[\s\S]*?(<\/metadata>)/,(_,a,b)=>a+profiles.template.application+b);
 xml=xml.replace(/(<metadata\s+name=["']BambuStudio:3mfVersion["'][^>]*>)[\s\S]*?(<\/metadata>)/,(_,a,b)=>a+profiles.template.threeMfVersion+b);
 const stripColor=s=>s.replace(/(<triangle\b[^>]*?)\s+(?:[\w-]+:)?(?:paint_color|mmu_segmentation)=["'][^"']*["']/g,'$1');
 let paint=0;const supportFeatures=[];
 for(const [name,e] of map){if(!/^3D\/.*\.model$/i.test(name))continue;const original=name===MODEL?model:await read(e);let s=name===MODEL?xml:original;
  const supports=(s.match(/\b(?:paint_supports?|custom_supports|support|support_enforcer|support_blocker)=["'][^"']*["']/g)||[]).length;supportFeatures.push({name,supportAttributes:supports});
  if(slots>1){const before=s;s=stripColor(s);if(before!==s)paint++;}
  if(name===MODEL||s!==original)map.set(name,await entry(name,s));
 }
 let meta=metadata.replace(/<metadata\b[^>]*\bkey=["'](?:extruder|support_filament|support_interface_filament)["'][^>]*\/>/g,tag=>tag.replace(/(\bvalue=["'])[^"']*(["'])/,(_,a,b)=>a+(attr(tag,'key')==='extruder'?'1':'0')+b));
 meta=meta.replace(/<metadata\b[^>]*\bkey=["'](?:gcode_file|filament_map|filament_map_mode|filament_maps|filament_map_id|post_process)["'][^>]*\/>/g,'');
 map.set(META,await entry(META,meta));map.set(CFG,await entry(CFG,JSON.stringify(built.config,null,2)));
 const removed=[];for(const name of [...map.keys()])if(/\.(?:gcode|gco|bgcode)(?:\..*)?$/i.test(name)||/^Metadata\/(?:slice_info\.config|custom_gcode_per_layer\.xml|filament_sequence\.json)$/i.test(name)){map.delete(name);removed.push(name);}
 if(removed.length)warnings.push('Se quitaron resultados laminados, secuencias y G-code personalizados de origen; hay que laminar otra vez.');
 if(paint)warnings.push('Se quitaron asignaciones de color pintado; las máscaras de soporte no se modificaron.');
 warnings.push('La apertura y el laminado deben validarse en Flash Studio antes de aprobar. Los ajustes específicos por objeto y modificadores se conservan estructuralmente; compatibilidad semántica no garantizada.');
 const blob=pack(map),name=file.name.replace(/\.3mf$/i,'')+'_Flashforge_5MPro_'+nozzle.replace('.','')+'.3mf',output=new File([blob],name,{type:'model/3mf'});
 const check=await openZip(output),cfg=JSON.parse(await read(check.get(CFG)));if(cfg.printer_model!=='Flashforge Adventurer 5M Pro'||String(cfg.nozzle_diameter[0])!==nozzle||!check.has(META)||!check.has(MODEL))fail('Validación del proyecto convertido falló.');
 // Comprueba que las entradas de geometría y modificadores sigan presentes.
 for(const x of supportFeatures)if(!check.has(x.name))fail('Falta una malla original.');
 const report={source:src.printer_model,target:cfg.printer_model,nozzle,material:built.material,instances:moved.count,plates:(metadata.match(/<plate\b/g)||[]).length,kept:built.kept,supportFeatures,removed,warnings,layerHeight:cfg.layer_height,wallLoops:cfg.wall_loops,infill:cfg.sparse_infill_density,support:cfg.enable_support,bytes:output.size};
 return {file:output,report};
}
root.ZD3DFlashforge={convert,openZip,read,pack,entry,makeConfig};
})(globalThis);
