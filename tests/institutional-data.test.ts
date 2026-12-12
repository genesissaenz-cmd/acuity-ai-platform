import assert from 'node:assert/strict';
import test from 'node:test';
import { aggregateFramework, buildDomainVisualizationRecords } from '../src/institutional-data.ts';

const snapshot={organization:{frameworkAssignments:{'Marketing:position:1':{user:'user-1',assistant:null}}},domains:[
  {name:'Marketing',framework:{managerRole:'Marketing Manager',positions:2,functions:[
    {department:'Outreach',capability:'Outreach planning',example:'Plan outreach'},
    {department:'Events',capability:'Event support',example:'Support events'}]}},
  {name:'Administrative',framework:{managerRole:'Office Manager',positions:1,functions:[
    {department:'Records',capability:'Records coordination',example:'Coordinate records'}]}},
]};

test('spatial records derive accessible names, function details, allocations and assignments from the supplied snapshot',()=>{
  const records=buildDomainVisualizationRecords({domainNames:['Marketing'],framework:snapshot,
    assistants:[{id:'marketing-assistant',name:'Marketing Assistant',domain:'Marketing'}],skills:[]});
  assert.equal(records.length,1);
  assert.equal(records[0].definedFunctionCount,2);
  assert.equal(records[0].allocatedPositions,2);
  assert.equal(records[0].definedFunctions?.[0].department,'Outreach');
  assert.deepEqual(records[0].positionAssignments,[
    {index:1,user:'user-1',assistant:null},{index:2,user:null,assistant:null}
  ]);
  assert.equal(records[0].availability,'configured');
  assert.deepEqual(aggregateFramework(records),{domains:1,functions:2,positions:2});
});

test('only accessible domains contribute to framework aggregates',()=>{
  const records=buildDomainVisualizationRecords({domainNames:['Marketing'],framework:snapshot});
  assert.deepEqual(records.map(record=>record.label),['Marketing']);
  assert.deepEqual(aggregateFramework(records),{domains:1,functions:2,positions:2});
});

test('missing framework data remains unknown rather than being converted to zero',()=>{
  const records=buildDomainVisualizationRecords({domainNames:['Marketing'],assistants:[],skills:[]});
  assert.equal(records[0].definedFunctionCount,undefined);
  assert.equal(records[0].allocatedPositions,undefined);
  assert.equal(records[0].availability,'unknown');
  assert.deepEqual(aggregateFramework(records),{domains:1,functions:null,positions:null});
});

test('empty and variable domain sets aggregate without fixed framework constants',()=>{
  assert.deepEqual(aggregateFramework([]),{domains:0,functions:0,positions:0});
  const records=buildDomainVisualizationRecords({domainNames:['Administrative','Marketing'],framework:snapshot});
  assert.deepEqual(aggregateFramework(records),{domains:2,functions:3,positions:3});
});
