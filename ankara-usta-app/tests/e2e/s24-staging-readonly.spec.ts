import {expect,test} from '@playwright/test';

test('staging directory shows map and no unearned milestones',async({page})=>{
  await page.goto('/ustalar?view=split');
  await expect(page.getByRole('region',{name:'Ankara Usta Arama Haritası'})).toBeVisible();
  await expect(page.getByRole('article',{name:/Doğrulanmış profil/i}).first()).toBeVisible();
  await expect(page.getByRole('button',{name:/iş tamamladı/})).toHaveCount(0);
});

test('connection error preserves a usable map and one recovery action',async({page})=>{
  await page.goto('/ustalar?view=split&fixture=connection-error');
  await expect(page.getByText('Usta verileri şu anda yüklenemiyor',{exact:true})).toBeVisible();
  await expect(page.getByRole('region',{name:'Ankara Usta Arama Haritası'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Tekrar dene'})).toHaveCount(1);
  await expect(page.getByTestId('directory-empty-state')).toHaveCount(0);
});
