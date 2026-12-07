import { expect, test } from '@playwright/test';

test('workspace deletion requires a typed identifier and the institution can export approved data',async ({page})=>{
  await page.goto('/#workspace');
  await page.getByRole('button',{name:'New conversation'}).click();
  await page.getByRole('textbox',{name:'Conversation title'}).fill('Disposable lifecycle conversation');
  const response=page.waitForResponse(reply=>reply.request().method()==='POST' && new URL(reply.url()).pathname==='/api/conversations');
  await page.getByRole('button',{name:'Create conversation'}).click();
  const {id}=await (await response).json();
  await expect(page.getByRole('heading',{name:'Disposable lifecycle conversation'})).toBeVisible();

  await page.getByText('Text attachments',{exact:true}).click();
  const upload=page.waitForResponse(reply=>reply.request().method()==='POST' && new URL(reply.url()).pathname.endsWith('/attachments'));
  await page.getByLabel('Attach UTF-8 text or Markdown').setInputFiles({
    name:'lifecycle.txt',mimeType:'text/plain',buffer:Buffer.from('Disposable attachment fixture')
  });
  const {id:attachment}=await (await upload).json();
  await expect(page.getByText('lifecycle.txt',{exact:true})).toBeVisible();
  const attachmentDelete=page.getByRole('button',{name:'Delete attachment',exact:true});
  await attachmentDelete.click();
  await expect(attachmentDelete).toBeDisabled();
  await page.getByLabel('Enter '+attachment+' to confirm permanent deletion').fill(attachment);
  await attachmentDelete.click();
  await expect(page.getByText('lifecycle.txt',{exact:true})).toHaveCount(0);

  const conversationDelete=page.getByRole('button',{name:'Delete conversation',exact:true});
  await conversationDelete.click();
  await expect(conversationDelete).toBeDisabled();
  await page.getByLabel('Enter '+id+' to confirm permanent deletion').fill(id);
  await conversationDelete.click();
  await expect(page.getByRole('heading',{name:'New task',exact:true})).toBeVisible();

  await page.goto('/#institutions');
  await expect(page.getByRole('heading',{name:'Data lifecycle',exact:true})).toBeVisible();
  const exportButton=page.getByRole('button',{name:'Download export',exact:true});
  await expect(exportButton).toBeDisabled();
  await page.getByLabel('Institution identifier for confirmation').fill('demo-institution');
  const download=page.waitForEvent('download');
  await exportButton.click();
  expect((await download).suggestedFilename()).toBe('acuity-members-1.json');
});
