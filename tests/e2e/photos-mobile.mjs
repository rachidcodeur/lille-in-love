import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright-core';
import sharp from 'sharp';
const base=process.env.E2E_BASE_URL??'http://127.0.0.1:3119';
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
try {
 for(const device of ['iPhone 13','Pixel 7']) {
  const context=await browser.newContext({...devices[device]});
  await context.addInitScript(()=>localStorage.setItem('lil-inscription-draft-v1-court',JSON.stringify({index:999,values:{consent:true,gender:"femme",firstName:"Test",lastName:"Mobile",email:"test@example.com"},startedAt:Date.now()-60000})));
  const page=await context.newPage();
  // Toutes les écritures sont locales : serveur lancé avec le faux backend.
  await page.goto(base+'/embed/court');await page.waitForSelector('input[type=file]',{state:'attached'});
  const image=await sharp({create:{width:1600,height:1000,channels:3,background:'white'}}).jpeg().toBuffer();
  const file={name:'test.jpg',mimeType:'image/jpeg',buffer:image};
  assert.equal(await page.getByRole('button',{name:'Continuer sans photo'}).count(),0);
  await page.setInputFiles('input[type=file]',file);
  await page.waitForFunction(()=>document.querySelectorAll('.lil-thumb').length===1&&!document.querySelector('.lil-thumb-progress'));
  await page.getByRole('button',{name:'Retirer cette photo'}).click();
  await page.route('**/api/upload',r=>r.fulfill({status:413,body:'too large'}));
  await page.setInputFiles('input[type=file]',file);await page.getByRole('button',{name:'Réessayer'}).waitFor();
  assert.match(await page.locator('.lil-thumb-progress').innerText(),/poids/);
  await page.getByRole('button',{name:'Continuer sans photo'}).waitFor();
  await page.unroute('**/api/upload');await page.getByRole('button',{name:'Réessayer'}).click();
  await page.waitForFunction(()=>!document.querySelector('.lil-thumb-progress'));
  await page.getByRole('button',{name:'Retirer cette photo'}).click();
  // Un décodeur natif qui ne répond jamais : la préparation passe au serveur.
  await page.evaluate(()=>{window.createImageBitmap=()=>new Promise(()=>{});const original=window.setTimeout;window.setTimeout=function(fn,ms,...args){return original(fn,ms===30000?100:ms,...args)}});
  const png=await sharp({create:{width:1600,height:1000,channels:3,background:'red'}}).png({compressionLevel:0}).toBuffer();
  await page.setInputFiles('input[type=file]',{name:'large.png',mimeType:'image/png',buffer:png});
  await page.waitForFunction(()=>!document.querySelector('.lil-thumb-progress')&&document.querySelector('.lil-thumb'));
  assert.equal(await page.getByRole('button',{name:'Continuer sans photo'}).count(),0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.getByRole('button',{name:'Retirer cette photo'}).click();
  await page.route('**/api/upload',r=>r.fulfill({status:502,body:'error'}));
  let submitted;
  await page.route('**/api/inscription',r=>{submitted=r.request().postDataJSON();return r.fulfill({status:400,contentType:'application/json',body:JSON.stringify({error:'Test sans inscription réelle'})})});
  await page.setInputFiles('input[type=file]',file);
  await Promise.all([page.waitForResponse('**/api/inscription'), page.getByRole('button',{name:'Continuer sans photo'}).click()]);
  assert.equal(submitted.photoUploadFailed,true);
  assert.deepEqual(submitted.photos,[]);
  console.log('OK',device,'exception après échec envoyée avec zéro photo');
  console.log('OK',device,'JPEG, 413 + retry, préparation bloquée → serveur, aucun débordement');
  await context.close();
 }
} finally {await browser.close()}
