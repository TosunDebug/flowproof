import { validateManifest } from '@tosundebug/flowproof';
const definition = {
  schemaVersion:1,
  flows:[
    {id:'record-save',page:'/',scenarios:[
      {id:'happy',kind:'happy_path',requiredSteps:['open','save','reload'],requiredAssertions:['api-status','api-business','saved','persisted']},
      {id:'invalid',kind:'invalid_input',requiredSteps:['open','invalid-input'],requiredAssertions:['disabled','no-write','unchanged']},
      {id:'cancel',kind:'cancel',requiredSteps:['open','cancel','reload'],requiredAssertions:['cancelled','unchanged','no-write']},
      {id:'retry',kind:'retry',requiredSteps:['open','first-save','retry-save','reload'],requiredAssertions:['first-error','retry-status','persisted']},
      {id:'duplicate',kind:'duplicate_submission',requiredSteps:['open','submit','reload'],requiredAssertions:['busy-disabled','single-write','persisted']},
    ]},
    {id:'record-edit',page:'/',scenarios:[{id:'happy',kind:'happy_path',requiredSteps:['seed','open','save','reload'],requiredAssertions:['api-status','saved','persisted']}]},
    {id:'record-delete',page:'/',scenarios:[{id:'happy',kind:'happy_path',requiredSteps:['seed','open','delete','reload'],requiredAssertions:['api-status','removed','persisted']}]},
  ],
};
if(process.env.FLOWPROOF_DEMO_SINGLE==='1') {
  definition.flows=definition.flows.filter(f=>f.id==='record-save');
  definition.flows[0]!.scenarios=definition.flows[0]!.scenarios.filter(s=>s.id==='happy');
}
export const manifest=validateManifest(definition);
