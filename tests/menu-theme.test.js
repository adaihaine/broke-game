import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=f=>fs.readFileSync(new URL('../'+f,import.meta.url),'utf8');
const index=read('index.html');
const salon=read('salon.html');
const legacy=read('salon-v2.html');
const artwork=html=>[...html.matchAll(/<div class="home-art" aria-hidden="true">([\s\S]*?)<span class="home-robber-mouth"><\/span><\/div><\/div>/g)].map(m=>m[0]);
test('all menus share the identical approved artwork and theme',()=>{
 const copies=[...artwork(index),...artwork(salon),...artwork(legacy)];
 assert.equal(copies.length,4);
 assert.ok(copies.every(c=>c===copies[0]));
 for(const html of [index,salon,legacy])assert.match(html,/href="\.\/menu-theme\.css\?v=/);
 const css=read('menu-theme.css');assert.match(css,/\.home-intro\.compact-brand/);assert.match(css,/\.menu-mode-heading\.menu-remote/);
});
test('menu controls retain unique IDs and both lobby paths preserve private room actions',()=>{
 for(const html of [index,salon,legacy]){
  const ids=[...html.matchAll(/<[^>]+\sid="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(new Set(ids).size,ids.length);
 }
 for(const html of [salon,legacy])for(const id of ['nickname','create','join-toggle','join-area','join-code','join','entry','lobby','ready','start','leave','status','error'])assert.ok(html.includes('id="'+id+'"'),id);
 for(const id of ['home-back','select-local','select-online','count','target','timed','start'])assert.ok(index.includes('id="'+id+'"'),id);
});
