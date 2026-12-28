import {readFile,readdir,writeFile,mkdir} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {minify} from 'terser';
import {zipSync,unzipSync,strToU8} from 'fflate';
import assert from 'node:assert/strict';

const pkg=JSON.parse(await readFile('package.json','utf8'));
const config=pkg[pkg.name];
const dest=config.packageName.replace('${name}',pkg.name).replace('${version}',pkg.version);
const files={};
async function add(path){
  if(path.endsWith('/**')){
    const dir=path.slice(0,-3);
    for(const entry of await readdir(dir,{withFileTypes:true})){
      assert(entry.isDirectory()||entry.isFile());
      await add(dir+'/'+entry.name+(entry.isDirectory()?'/**':''));
    }
    return;
  }
  assert(!path.match(/(^|\/)\.|\.local\.|_settings\.dev|\.map$/));
  let bytes=await readFile(path);
  if(path.endsWith('.js')){
    const check=input=>{
      const r=spawnSync(process.execPath,['--input-type=module','--check'],{input});
      assert.equal(r.status,0,String(r.stderr));
    };
    check(bytes);
    if(config.minify&&!path.endsWith('.min.js'))bytes=strToU8((await minify(bytes.toString(),{module:true})).code);
    check(bytes);
  }
  files[path]=bytes;
}
for(const path of config.include)await add(path);
for(const path of ['index.html','assets/js/app.js','assets/css/history.css','_settings.default'])assert(files[path]);
const zip=zipSync(files,{level:9});
const verify=unzipSync(zip);
for(const [name,content] of Object.entries(files))assert(Buffer.from(content).equals(verify[name]));
await mkdir('release',{recursive:true});
await writeFile(dest,zip);
console.log(dest,Object.keys(files).length,'files,',zip.length,'bytes');
