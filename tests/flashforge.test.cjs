// Node >=22: node tests/flashforge.test.cjs
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
require('../flashforge.js');const z=globalThis.ZD3DFlashforge;
const load=n=>JSON.parse(fs.readFileSync(path.join(__dirname,'../ff-profiles',n),'utf8'));
const profiles=n=>({template:load('template.json'),machine:load('machine-'+n+'.json'),processes:load('process-'+n+'.json'),filaments:load('filaments.json')});
async function fixture(){const map=new Map(),src={printer_model:'Bambu Lab A1',printable_area:['0x0','256x0','256x256','0x256'],layer_height:'0.2',wall_loops:'4',sparse_infill_density:'25%',enable_support:'1',support_type:'tree(auto)',filament_type:['PLA','PLA'],filament_colour:['#123456','#FFFFFF'],machine_start_gcode:'SOURCE_UNSAFE'};
const xml='<model unit="millimeter"><metadata name="Application">BambuStudio-test</metadata><metadata name="BambuStudio:3mfVersion">1</metadata><resources><object id="1"><mesh><vertices><vertex x="1" y="2" z="3"/></vertices><triangles><triangle v1="0" v2="0" v3="0" paint_supports="3" paint_color="4"/></triangles></mesh></object></resources><build><item objectid="1" transform="1 0 0 0 1 0 0 0 1 128 128 0"/></build></model>';
const meta='<config><object id="1"><metadata key="extruder" value="2"/><part id="1" subtype="modifier"><metadata key="wall_loops" value="5"/></part></object><plate><model_instance><metadata key="object_id" value="1"/></model_instance></plate></config>';
for(const [n,s] of Object.entries({'3D/3dmodel.model':xml,'Metadata/model_settings.config':meta,'Metadata/project_settings.config':JSON.stringify(src),'Metadata/plate_1.gcode':'old'}))map.set(n,await z.entry(n,s));
return new File([z.pack(map)],'fixture.3mf');}
(async()=>{const input=await fixture(),original=Buffer.from(await input.arrayBuffer());
await assert.rejects(z.convert(input,'0.4',{profiles:profiles('0.4')}),/monocolor/);
for(const n of ['0.25','0.4','0.6','0.8']){const r=await z.convert(input,n,{profiles:profiles(n),mergeColors:true}),map=await z.openZip(r.file),cfg=JSON.parse(await z.read(map.get('Metadata/project_settings.config'))),xml=await z.read(map.get('3D/3dmodel.model')),meta=await z.read(map.get('Metadata/model_settings.config'));
 assert.equal(cfg.printer_model,'Flashforge Adventurer 5M Pro');assert.equal(cfg.nozzle_diameter[0],n);assert.equal(cfg.enable_support,'1');assert.equal(cfg.wall_loops,'4');assert.equal(cfg.sparse_infill_density,'25%');assert.notEqual(cfg.machine_start_gcode,'SOURCE_UNSAFE');assert.match(xml,/paint_supports="3"/);assert.doesNotMatch(xml,/paint_color=/);assert.match(xml,/1 0 0 0 1 0 0 0 1 0 0 0/);assert.match(meta,/subtype="modifier"/);assert.match(meta,/key="wall_loops" value="5"/);assert.match(meta,/key="extruder" value="1"/);assert(!map.has('Metadata/plate_1.gcode'));assert.deepEqual(Buffer.from(await input.arrayBuffer()),original);}
await assert.rejects(z.convert(new File(['not zip'],'bad.3mf'),'0.4',{profiles:profiles('0.4')}),/ZIP/);
console.log('OK: 4 boquillas, soporte pintado, modificador, geometría, perfil, aprobación monocolor, ZIP inválido y original inalterado.');
})().catch(e=>{console.error(e);process.exitCode=1;});