import { expect, type Page } from '@playwright/test';
import { createFlowTest } from '@tosundebug/flowproof/playwright';
import { manifest } from './manifest.js';
const test=createFlowTest(manifest);
async function open(page:Page, mode='persistent'){
 await page.goto('/?mode='+mode);
 await expect(page.locator('body')).toHaveAttribute('data-ready','true');
}
async function save(page:Page, name:string, method='POST'){
 await page.getByLabel('Name',{exact:true}).fill(name);
 const response=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/records'&&r.request().method()===method);
 await page.getByRole('button',{name:'Save',exact:true}).click();
 return await response;
}
async function stored(page:Page){return await (await page.request.get('/api/records')).json();}
test('saves and persists',async({page,flow})=>{
 await flow.run('record-save','happy',async f=>{
  await f.step('open',()=>open(page,process.env.FLOWPROOF_FAULT ?? 'persistent'));
  const response=await f.step('save',()=>save(page,'Sample task'));
  await f.check('api-status',()=>expect(response.status()).toBe(Number(process.env.FLOWPROOF_EXPECT_STATUS ?? 201)));
  const saved = await response.json();
  await f.check('api-business',async()=>{expect(saved.ok).toBe(true);expect(saved.id).toMatch(/^[0-9a-f-]{36}$/);});
  await f.check('saved',async()=>{await expect(page.getByRole('status')).toHaveText('Saved');await expect(page.getByTestId('saved-name')).toHaveText('Sample task');});
  await f.step('reload',()=>page.reload());
  await f.check('persisted',async()=>{
   await expect(page.getByTestId('saved-name')).toHaveText('Sample task');
   await expect(page.getByTestId('saved-id')).toHaveText(saved.id);
   const state=await stored(page);
   expect(state.records).toEqual([{id:saved.id,name:'Sample task'}]);
  });
 });
});
test('invalid input performs no write',async({page,flow})=>{
 await flow.run('record-save','invalid',async f=>{
  await f.step('open',()=>open(page));
  await f.step('invalid-input',async()=>{await page.getByLabel('Name',{exact:true}).fill(' ');await page.getByLabel('Name',{exact:true}).press('Enter');});
  await f.check('disabled',()=>expect(page.getByRole('button',{name:'Save',exact:true})).toBeDisabled());
  await f.check('no-write',async()=>expect((await stored(page)).attempts).toBe(0));
  await f.check('unchanged',async()=>expect((await stored(page)).name).toBeNull());
 });
});
test('cancel never stores the edit',async({page,flow})=>{
 await flow.run('record-save','cancel',async f=>{
  await f.step('open',()=>open(page));
  await f.step('cancel',async()=>{await page.getByLabel('Name',{exact:true}).fill('Cancelled task');await page.getByRole('button',{name:'Cancel',exact:true}).click();});
  await f.check('cancelled',()=>expect(page.getByRole('status')).toHaveText('Cancelled'));
  await f.step('reload',()=>page.reload());
  await f.check('unchanged',()=>expect(page.getByTestId('saved-name')).toHaveText('(none)'));
  await f.check('no-write',async()=>expect((await stored(page)).attempts).toBe(0));
 });
});
test('explicit application retry preserves the result',async({page,flow})=>{
 await flow.run('record-save','retry',async f=>{
  await f.step('open',()=>open(page,'retry'));
  const first=await f.step('first-save',()=>save(page,'Retry task'));
  await f.check('first-error',async()=>{expect(first.status()).toBe(503);await expect(page.getByRole('status')).toHaveText('Save failed');});
  const next=await f.step('retry-save',()=>save(page,'Retry task'));
  await f.check('retry-status',()=>expect(next.status()).toBe(201));
  const saved=await next.json();
  await f.step('reload',()=>page.reload());
  await f.check('persisted',async()=>{
   await expect(page.getByTestId('saved-name')).toHaveText('Retry task');
   await expect(page.getByTestId('saved-id')).toHaveText(saved.id);
   expect((await stored(page)).records).toEqual([{id:saved.id,name:'Retry task'}]);
  });
 });
});
test('busy form prevents duplicate writes',async({page,flow})=>{
 await flow.run('record-save','duplicate',async f=>{
  await f.step('open',()=>open(page,'slow-write'));
  await f.step('submit',async()=>{
   await page.getByLabel('Name',{exact:true}).fill('Single task');
   await page.locator('form').evaluate(form=>{form.requestSubmit();form.requestSubmit();});
  });
  await f.check('busy-disabled',()=>expect(page.getByRole('button',{name:'Save',exact:true})).toBeDisabled());
  await expect(page.getByRole('status')).toHaveText('Saved');
  await f.check('single-write',async()=>expect((await stored(page)).writes).toBe(1));
  await f.step('reload',()=>page.reload());
  await f.check('persisted',()=>expect(page.getByTestId('saved-name')).toHaveText('Single task'));
 });
});
test('edits the stored record',async({page,flow})=>{
 await flow.run('record-edit','happy',async f=>{
  const seeded=await f.step('seed',async()=>{const r=await page.request.post('/api/records',{data:{name:'Old task'}});expect(r.status()).toBe(201);return await r.json();});
  await f.step('open',()=>open(page));
  const response=await f.step('save',()=>save(page,'Edited task','PUT'));
  await f.check('api-status',()=>expect(response.status()).toBe(200));
  await f.check('saved',()=>expect(page.getByTestId('saved-name')).toHaveText('Edited task'));
  await f.step('reload',()=>page.reload());
  await f.check('persisted',async()=>{
   await expect(page.getByTestId('saved-name')).toHaveText('Edited task');
   await expect(page.getByTestId('saved-id')).toHaveText(seeded.id);
   expect((await stored(page)).records).toEqual([{id:seeded.id,name:'Edited task'}]);
  });
 });
});
test('deletes and confirms after reload',async({page,flow})=>{
 await flow.run('record-delete','happy',async f=>{
  await f.step('seed',async()=>{const r=await page.request.post('/api/records',{data:{name:'Delete task'}});expect(r.status()).toBe(201);});
  await f.step('open',()=>open(page));
  const response=await f.step('delete',async()=>{
   const response=page.waitForResponse(r=>r.request().method()==='DELETE');
   await page.getByRole('button',{name:'Delete',exact:true}).click();return await response;
  });
  await f.check('api-status',()=>expect(response.status()).toBe(200));
  await f.check('removed',()=>expect(page.getByTestId('saved-name')).toHaveText('(none)'));
  await f.step('reload',()=>page.reload());
  await f.check('persisted',async()=>{
   await expect(page.getByTestId('saved-name')).toHaveText('(none)');
   await expect(page.getByTestId('saved-id')).toHaveText('(none)');
   expect((await stored(page)).records).toEqual([]);
  });
 });
});
