import { _electron } from 'playwright'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { strict as assert } from 'node:assert'
import { createRequire } from 'node:module'

const appData=await mkdtemp(join(tmpdir(),'river-ss-test-'))
const electron=createRequire(import.meta.url)('electron')
const code='ABCDEFGHJKMNPQRSTVWX'
const owner='a'.repeat(64), other='b'.repeat(64)
const root=join(import.meta.dirname,'..')
async function run(id,secret,check){
 const env={...process.env,SEVENSAVE_LAUNCHER:'1'}
 for(const key of ['RIVER_PROFILE','SEVENSAVE_RIVER_CODE','SEVENSAVE_PROFILE'])delete env[key]
 if(id)env.SEVENSAVE_PROFILE=JSON.stringify({name:id===owner?'Аня':'Маша',id,avatar:null})
 if(secret)env.SEVENSAVE_RIVER_CODE=secret
 const app=await _electron.launch({executablePath:electron,args:[root,'--user-data-dir='+appData,'--host-resolver-rules=MAP * ~NOTFOUND'],env})
 try{
 const w=await app.firstWindow()
 w.setDefaultTimeout(7500)
 await check(w)
 }finally{await app.close()}
}
const home=w=>w.locator('.home').waitFor()
const read=(w,k)=>w.evaluate(key=>localStorage.getItem('river.'+key),k)
await run(null,null,async w=>{
 await home(w)
 await w.evaluate(secret=>{
 localStorage.setItem('river.profile',JSON.stringify({name:'До обновления',secret,token:'legacy',rating:1532,ratingGames:41,migrated:true}))
 localStorage.setItem('river.settings',JSON.stringify({felt:'wine'}))
 localStorage.setItem('river.seenVersion',JSON.stringify('1.8.6'))
 },code)
})
await run(owner,code,async w=>{
 await w.getByText('Это мой профиль').click()
 await home(w)
 assert.equal(await read(w,'sevensave.owner'),owner)
 assert.equal(JSON.parse(await read(w,'profile')).rating,1532)
 assert.equal(await w.locator('.home__me-name').innerText(),'Аня')
 assert.equal(await w.locator('html').getAttribute('data-felt'),'wine')
})
await run(other,null,async w=>{
 await home(w)
 const second=JSON.parse(await read(w,'ss-'+other+'.profile'))
 assert.notEqual(second.secret,code)
 assert.equal(JSON.parse(await read(w,'profile')).token,'legacy')
})
await run(null,null,async w=>{
 await home(w)
 assert.notEqual(JSON.parse(await read(w,'guest.profile')).secret,code)
 assert.equal(JSON.parse(await read(w,'profile')).ratingGames,41)
})
await run(owner,code,async w=>{
 await home(w)
 assert.equal(JSON.parse(await read(w,'profile')).token,'legacy')
 assert.equal(await w.locator('.home__me-name').innerText(),'Аня')
})
console.log('River legacy → owner → second account → guest → owner passed')
