import { test, expect } from '@playwright/test';
const route='http://127.0.0.1:8765/science-labs/';
test.beforeEach(async ({page})=>{await page.goto(route);await expect(page.locator('#title')).toHaveText('Plant anatomy')});
test('all ten laboratories navigate and preserve one panel per type',async ({page})=>{
 for(const topic of ['Living rhizosphere','Diagnostic reasoning','VPD & transpiration','Trichomes & terpenes','Developmental timeline','Genetics & breeding','Light laboratory','Nutrient & water transport','Evidence interpretation','Plant anatomy']){
   await page.locator('#navigation a', {hasText:topic}).click();
   await expect(page.locator('#title')).toHaveText(topic);
   await expect(page.getByRole('heading',{name:'Scientific interpretation',exact:true})).toBeVisible();
   await expect(page.locator('.quiz')).toHaveCount(0);
   await expect(page.getByRole('heading',{name:'Check your understanding',exact:true})).toHaveCount(0);
   const scientific=await page.locator('#interactive svg[aria-label^="Conceptual sequence"]').count();
   expect(scientific).toBeLessThanOrEqual(1);
 }
});
test('VPD updates from user measurements, with uncertainty interval',async ({page})=>{
 await page.locator('#navigation a',{hasText:'VPD & transpiration'}).click();
 await expect(page.locator('#answer')).toHaveText('0.97');
 const bounds=page.locator('[data-quantitative-lab] .metricbox');
 await expect(bounds).toHaveText('Conservative bounds: 0.54 to 1.40 kPa');
 const initial=await bounds.textContent();
 await page.locator('#rh').evaluate(el=>{el.value='70';el.dispatchEvent(new Event('input',{bubbles:true}))});
 await expect(page.locator('#answer')).not.toHaveText('0.97');
 await expect(bounds).not.toHaveText(initial);
 await expect(bounds).toContainText('kPa');
});
test('DLI, genetics and diagnostic reasoning respond to controls',async ({page})=>{
 await page.locator('#navigation a',{hasText:'Light laboratory'}).click();
 await expect(page.locator('#dli')).toHaveText('21.60');
 const samples=page.locator('[data-quantitative-lab] input[type=number]');
 const summary=page.locator('[data-quantitative-lab] .metricbox');
 await expect(samples).toHaveCount(5);
 for(const sample of await samples.all()) await sample.fill('100.5');
 await expect(summary).toContainText('Mean 100.5');
 await expect(summary).toContainText('CV 0.0%');
 await samples.first().fill('');
 await expect(summary).toContainText('blank readings are not zero');
 await page.locator('#navigation a',{hasText:'Genetics & breeding'}).click();
 await expect(page.locator('[data-quantitative-lab]')).toContainText('AA: 25.0%');
 await page.locator('#navigation a',{hasText:'Diagnostic reasoning'}).click();
 const exercise=page.locator('[data-differential-tool]');
 await expect(exercise).toBeVisible();
 await exercise.getByRole('button',{name:'Mostly upper canopy'}).click();
 await expect(exercise).toContainText('Hypotheses to investigate');
 await expect(exercise).toContainText('not statistical probabilities');
});
test('mobile has no horizontal viewport overflow and all controls are reachable',async ({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.reload();
 const bounds=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,client:document.documentElement.clientWidth}));
 expect(bounds.scroll).toBeLessThanOrEqual(bounds.client+2);
 await page.locator('#navigation a',{hasText:'Trichomes & terpenes'}).click();
 await expect(page.locator('#interactive')).toContainText('Plastidial MEP pathway');
});

test('diagnostic observations explain matching evidence and reset correctly',async ({page})=>{
 await page.locator('#navigation a',{hasText:'Diagnostic reasoning'}).click();
 const exercise=page.locator('[data-differential-tool]');
 await expect(exercise.getByRole('group',{name:'Location',exact:true})).toBeVisible();
 await expect(exercise.getByRole('group',{name:'Measurements',exact:true})).toBeVisible();
 const upper=exercise.getByRole('button',{name:'Mostly upper canopy'});
 const heat=exercise.getByRole('button',{name:'Elevated leaf temperature measured'});
 await upper.click();
 await heat.click();
 await expect(upper).toHaveAttribute('aria-pressed','true');
 await expect(exercise).toContainText('Matching observations: Mostly upper canopy; Elevated leaf temperature measured.');
 await heat.click();
 await expect(exercise).toContainText('Matching observations: Mostly upper canopy.');
 await exercise.getByRole('button',{name:'Clear observations'}).click();
 await expect(upper).toHaveAttribute('aria-pressed','false');
 await expect(exercise).toContainText('Begin with observations');
 await expect(exercise.locator('.detail')).toHaveCount(0);
});

test('light uniformity identifies sample positions and handles zero mean',async ({page})=>{
 await page.locator('#navigation a',{hasText:'Light laboratory'}).click();
 const lab=page.locator('[data-quantitative-lab]');
 const inputs=lab.locator('input[type=number]');
 const summary=lab.locator('.metricbox');
 await expect(lab.getByRole('spinbutton',{name:/Center PPFD/})).toBeVisible();
 for(const input of await inputs.all()) await input.fill('100');
 await expect(summary).toContainText('Minimum/mean 100.0%');
 await inputs.first().fill('0');
 await expect(summary).toContainText('Minimum/mean 0.0%');
 for(const input of await inputs.all()) await input.fill('0');
 await expect(summary).toContainText('Minimum/mean undefined at zero mean');
});

for(const width of [320,1280]){
 test(`lab links, keyboard and browser history work at ${width}px`,async ({page,context})=>{
   await page.setViewportSize({width,height:820});
   const nav=page.getByRole('navigation',{name:'Science laboratories'});
   const title=page.locator('#title');
   const light=nav.getByText('Light laboratory',{exact:true});
   const vpd=nav.getByText('VPD & transpiration',{exact:true});
   await light.focus();
   await page.keyboard.press('Enter');
   await expect(title).toHaveText('Light laboratory');
   await expect(page.locator('#dli')).toHaveText('21.60');
   await vpd.click();
   await expect(title).toHaveText('VPD & transpiration');
   await page.goBack();
   await expect(title).toHaveText('Light laboratory');
   await expect(page.locator('[data-quantitative-lab]')).toHaveCount(1);
   await page.goForward();
   await expect(title).toHaveText('VPD & transpiration');
   await expect(page.locator('#answer')).toHaveText('0.97');
   await expect(vpd).toHaveAttribute('aria-current','location');
   const href=await light.getAttribute('href');
   expect(href).toBe('#lighting');
   const shared=await context.newPage();
   await shared.goto(new URL(href,route).href);
   await expect(shared.locator('#dli')).toHaveText('21.60');
   await shared.close();
   await light.focus();
   await page.keyboard.press('Enter');
   await expect(title).toBeFocused();
   await page.locator('#hours').fill('18');
   await expect(page.locator('#dli')).toHaveText('32.40');
   await light.click();
   await expect(page.locator('#dli')).toHaveText('32.40');
   await expect(nav.locator('[aria-current=location]')).toHaveCount(1);
   await page.goto(route+'#not-a-lab');
   await expect(title).toHaveText('Plant anatomy');
   await expect(page.locator('#interactive svg[aria-label^="Conceptual sequence"]')).toHaveCount(1);
 });
}

test('the anatomy explorer link is usable without JavaScript',async ({browser})=>{
 const context=await browser.newContext({javaScriptEnabled:false,viewport:{width:320,height:820}});
 try{
   const page=await context.newPage();
   await page.goto(route);
   await expect(page.locator('#title')).toHaveText('Plant anatomy');
   const reference=page.locator('#related');
   await expect(reference).toHaveAttribute('href','/atlas/anatomy-explorer/');
   await reference.click();
   await expect(page).toHaveURL(/\/atlas\/anatomy-explorer\/$/);
 }finally{await context.close()}
});
