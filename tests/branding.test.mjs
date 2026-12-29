import test from 'node:test';
import assert from 'node:assert/strict';
import {navFill,navText} from '../assets/js/ui/common.js';

test('bright tabs use a tint while dark accents retain their fill',()=>{
  assert.equal(navFill('#00adcd'),'#d6f2f7');
  assert.equal(navFill('#d52222'),'#d52222');
});

test('navigation keeps readable brand text on white and cyan',()=>{
  assert.equal(navText('#ffffff','#314990'),'#314990');
  assert.equal(navText('#00adcd','#092841'),'#092841');
});

test('navigation falls back to contrasting text for clashing colours',()=>{
  assert.equal(navText('#d52222','#314990'),'#ffffff');
  assert.equal(navText('#121212','#101010'),'#ffffff');
  assert.equal(navText('#FFFFFF','#EEEEEE'),'#000000');
  assert.equal(navText('#888888','#888888'),'#000000');
});
