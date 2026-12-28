import test from 'node:test';
import assert from 'node:assert/strict';
import {layout,move,reports} from '../assets/js/core/dashboard.js';

test('card preferences respect locked configuration and reject invalid values',()=>{
  const prefs=layout({});
  prefs.order=['hour','hour','missing'];
  prefs.cards.radio={hidden:true,width:7,type:'area',height:'unknown'};
  const saved=layout({},prefs);
  assert.equal(saved.order.length,reports.length);
  assert.equal(saved.order[0],'hour');
  assert.deepEqual(saved.cards.radio,{hidden:true,width:4,type:'horizontal',height:'auto'});
  const locked=layout({'dashboard.customise':'off','dashboard.layout.radio':'6,tall'},prefs);
  assert.equal(locked.editable,false);
  assert.deepEqual(locked.cards.radio,{hidden:false,width:6,height:'tall',type:'horizontal'});
  assert.equal(locked.order[0],'overview');
});
test('moving cards in both directions preserves all sections',()=>{
  const ids=['day','radio','hour'];
  assert.deepEqual(move(ids,'hour','day'),['hour','day','radio']);
  assert.deepEqual(move(ids,'day','hour'),['radio','hour','day']);
  assert.deepEqual(move(ids,'unknown','hour'),ids);
});
